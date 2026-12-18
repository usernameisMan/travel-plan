"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight, User } from "lucide-react";
import { getCreatorHref, getCreatorName, type CreatorRef } from "@/lib/creators";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/** The creator's name; opens their page with all public routes. */
export function CreatorLink({ creator, className }: { creator?: CreatorRef | null; className?: string }) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  // Trips saved for offline use before creators had pages carry a name without an id
  if (!creator?.id) return null;
  const name = getCreatorName(creator, isZh);

  return (
    <Link
      href={getCreatorHref(creator)}
      aria-label={isZh ? `创作者：${name}，查看全部路线` : `Creator: ${name}. See all routes`}
      className={cn(
        "tap-area inline-flex min-w-0 items-center gap-1 rounded-sm font-semibold text-mint-deep hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
        className
      )}
    >
      <User className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
      <span className="truncate">{name}</span>
      <ChevronRight className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
    </Link>
  );
}
