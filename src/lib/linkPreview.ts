import type { Metadata } from "next";
import { headers } from "next/headers";
import { parseMarkerDescription } from "@/lib/markerMeta";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "https://travel-plan-server-less-node.vercel.app";
const DEFAULT_TITLE = "PlanPinGo — AI 旅行地图攻略";
const DEFAULT_DESCRIPTION = "AI 智能旅行规划、精细地图攻略创作与实景导航";
const DEFAULT_IMAGE = "/markers/studio.png";

interface PreviewTrip {
  name?: string;
  description?: string;
  coverImgUrl?: string | null;
  itineraryDays?: Array<{ markers?: Array<{ description?: string }> }>;
}

/**
 * Only link-preview fetchers read these tags. Browsers send Sec-Fetch-Dest and set their own title,
 * so for them the lookup is skipped: it would delay the page and count an extra view.
 */
function isBrowserVisit(requestHeaders: Headers) {
  const userAgent = requestHeaders.get("user-agent") || "";
  return (
    requestHeaders.has("sec-fetch-dest") &&
    !/bot|crawl|spider|preview|externalhit|facebot|whatsapp|embed/i.test(userAgent)
  );
}

function findCover(trip: PreviewTrip): string | undefined {
  const candidates = [
    trip.coverImgUrl,
    ...(trip.itineraryDays || []).flatMap((day) =>
      (day.markers || []).map((marker) => parseMarkerDescription(marker.description).imageUrl)
    ),
  ];
  return candidates.find((url): url is string => /^https?:\/\//.test(url || ""));
}

/** Title, text and picture that chat apps show for a trip link. `path` is the API path of the trip. */
export async function getLinkPreview(
  path: string,
  pick: (body: any) => PreviewTrip | undefined
): Promise<Metadata> {
  const requestHeaders = headers();
  let trip: PreviewTrip | undefined;

  if (!isBrowserVisit(requestHeaders)) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) trip = pick(await response.json());
    } catch {
      // Slow or unreachable API: fall back to the site's own preview
    }
  }

  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0] || "https";
  const title = trip?.name?.trim() || DEFAULT_TITLE;
  const description = trip?.description?.trim().slice(0, 160) || DEFAULT_DESCRIPTION;
  const cover = trip && findCover(trip);
  const images = [cover || DEFAULT_IMAGE];

  // No `title` here: the root layout renders one, and the page renames the tab once the trip loads
  return {
    ...(host ? { metadataBase: new URL(`${protocol}://${host}`) } : {}),
    openGraph: { title, description, images, type: "article" },
    twitter: { card: cover ? "summary_large_image" : "summary", title, description, images },
  };
}
