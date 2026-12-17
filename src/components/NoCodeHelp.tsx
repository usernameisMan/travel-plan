"use client";

import React from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { getCreatorHref, type CreatorRef } from "@/lib/creators";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/**
 * "No code yet?" for a code-gated route: always leaves the reader a next step.
 * Signed out → sign in to see the contact; contact given → show it; no contact → the creator's page,
 * where their free routes are (a dead end before: signed-in readers saw nothing at all).
 */
export function NoCodeHelp({
  guide,
  contact,
  align = "center",
  className,
}: {
  guide: { creator?: CreatorRef | null };
  contact?: string | null;
  align?: "center" | "left";
  className?: string;
}) {
  const { isAuthenticated, isLoading } = useAuth0();
  const isZh = useLanguageStore((state) => state.language) === "zh";
  const textAlign = align === "center" ? "text-center" : "text-left";

  if (isLoading) return null;
  if (!isAuthenticated) return <ContactLoginPrompt className={cn("text-sm", className)} />;

  if (contact) {
    return (
      <p className={cn("text-sm text-gray-600", textAlign, className)}>
        {isZh ? "还没有码？联系创作者：" : "No code yet? Contact the creator: "}
        {/* Plain text on purpose: contact info is free text written by the creator */}
        <span className="font-semibold text-gray-900 select-all break-all">{contact}</span>
      </p>
    );
  }

  return (
    <p className={cn("text-sm text-gray-600", textAlign, className)}>
      {isZh ? "创作者还没留联系方式。" : "The creator has not left a contact yet. "}
      {guide.creator?.id && (
        <Link href={getCreatorHref(guide.creator)} className="font-semibold text-brand-700 hover:underline underline-offset-2">
          {isZh ? "去创作者主页看看免费路线" : "See their free routes"}
        </Link>
      )}
    </p>
  );
}
