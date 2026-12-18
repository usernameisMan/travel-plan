import { API_BASE_URL } from "@/lib/http";

// Route lookups shared by the read-only map pages. Results are kept for the session, so switching
// days or redrawing after a map style change does not request the same leg again.
// Requests that are already in flight are shared, and none of these functions reject.

export interface DirectionsRoute {
  geometry: any;
  distance: number;
  duration: number;
}

type Coordinate = string | number | null | undefined;
export type LngLat = [Coordinate, Coordinate];

const MAX_ENTRIES = 300;
const cache = new Map<string, Promise<any>>();

function remember<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit) return hit;

  const request = load()
    .catch(() => null)
    .then((result) => {
      // Failures stay retryable
      if (result === null) cache.delete(key);
      return result;
    });

  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, request);
  return request;
}

const toPath = (points: LngLat[]) =>
  points.map(([lng, lat]) => `${parseFloat(String(lng))},${parseFloat(String(lat))}`).join(";");

export function fetchMapboxRoute(profile: string, points: LngLat[]): Promise<DirectionsRoute | null> {
  const path = toPath(points);
  return remember(`mapbox:${profile}:${path}`, async () => {
    const resp = await fetch(
      `https://api.mapbox.com/directions/v5/mapbox/${profile}/${path}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`
    );
    const data = await resp.json();
    const route = data?.routes?.[0];
    if (!route) return null;
    return { geometry: route.geometry, distance: route.distance || 0, duration: route.duration || 0 };
  });
}

/** Request every leg at once; awaiting them one by one afterwards reuses these requests. */
export function warmMapboxLegs(profile: string, points: LngLat[]) {
  for (let i = 0; i < points.length - 1; i++) {
    void fetchMapboxRoute(profile, [points[i], points[i + 1]]);
  }
}

/** Raw transit response. Legs stay sequential because the upstream service limits request rates. */
export function fetchTransitRoute(from: LngLat, to: LngLat): Promise<any | null> {
  return remember(`transit:${toPath([from, to])}`, async () => {
    const resp = await fetch(`${API_BASE_URL}/api/route/transit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin: { lng: from[0], lat: from[1] },
        destination: { lng: to[0], lat: to[1] },
      }),
    });
    const data = await resp.json();
    return data?.success || data?.overseas ? data : null;
  });
}
