import type { Metadata } from "next";
import { getLinkPreview } from "@/lib/linkPreview";

export function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  return getLinkPreview(`/api/marketplace/${encodeURIComponent(params.id)}`, (body) => body?.data);
}

export default function RouteDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
