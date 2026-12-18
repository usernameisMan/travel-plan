import type { Metadata } from "next";
import { getLinkPreview } from "@/lib/linkPreview";

export function generateMetadata({ params }: { params: { shareCode: string } }): Promise<Metadata> {
  return getLinkPreview(
    `/api/shared/${encodeURIComponent(params.shareCode)}`,
    (body) => body?.data?.packet
  );
}

export default function SharedTripLayout({ children }: { children: React.ReactNode }) {
  return children;
}
