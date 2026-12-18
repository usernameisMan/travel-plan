import type { Metadata } from "next";
import { getLinkPreview } from "@/lib/linkPreview";

export function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  return getLinkPreview(`/api/marketplace/creators/${encodeURIComponent(params.id)}`, (body) => {
    const creator = body?.data;
    return creator && { name: creator.name || "旅行创作者", description: creator.bio };
  });
}

export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
