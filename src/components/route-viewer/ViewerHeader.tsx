"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  backLabel: string;
  /** A link back, or a handler when "back" depends on where the visitor came from */
  backHref?: string;
  onBack?: () => void;
  /** Access chip (free / code-gated / pass end), shown on every screen size */
  badge?: React.ReactNode;
  /** Creator, counts: the creator keeps a minimum width so phones never squeeze the name away */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}

/** The top bar every route page shares: back, title, one meta line, actions */
export function ViewerHeader({ title, backLabel, backHref, onBack, badge, meta, actions }: Props) {
  const backClass = "tap-area w-9 h-9 rounded-xl flex-shrink-0 text-gray-600 hover:bg-gray-100";
  return (
    <header data-nav-hide className="flex-shrink-0 bg-white border-b border-gray-200 px-3 sm:px-4 py-2 z-20">
      <div className="flex items-center gap-2 sm:gap-3">
        {backHref ? (
          <Button asChild variant="ghost" size="icon" className={backClass} aria-label={backLabel}>
            <Link href={backHref}>
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Button variant="ghost" size="icon" className={backClass} onClick={onBack} aria-label={backLabel}>
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="font-bold text-gray-900 text-sm sm:text-base leading-snug line-clamp-2 sm:line-clamp-1" title={title}>
            {title}
          </h1>
          {(badge || meta) && (
            <div className="mt-0.5 flex items-center gap-2 text-xs text-gray-600 min-w-0 overflow-hidden whitespace-nowrap">
              {badge}
              {meta}
            </div>
          )}
        </div>
        {actions && <div className="flex items-center gap-1.5 flex-shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

/** Header chip: blue for code-gated, sky wash for free, green once unlocked (with the end time) */
export function AccessBadge({ tone, children }: { tone: "gated" | "free" | "unlocked" | "neutral"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0",
        tone === "gated" && "bg-brand-700 text-white",
        tone === "free" && "bg-brand-50 text-brand-800 border border-brand-100",
        tone === "unlocked" && "bg-emerald-700 text-white",
        tone === "neutral" && "bg-gray-100 text-gray-700"
      )}
    >
      {children}
    </span>
  );
}
