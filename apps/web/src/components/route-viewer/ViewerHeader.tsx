"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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

/** Square paper key for the header: back, share, menu. 44px on touch screens, 40px with a mouse */
export const headerIconButton =
  "j-btn j-btn-paper !min-h-0 h-11 w-11 sm:h-10 sm:w-10 !p-0 !rounded-card flex-shrink-0";
/** Labelled paper button for the header (Edit, Favorite, Share) */
export const headerButton = "j-btn j-btn-paper j-btn-sm !min-h-0 h-11 sm:h-10 !px-3 !rounded-card text-xs flex-shrink-0";

/** The top bar every route page shares: back, title, one meta line, actions. A strip of paper above the map */
export function ViewerHeader({ title, backLabel, backHref, onBack, badge, meta, actions }: Props) {
  const back = <ArrowLeft className="w-5 h-5" aria-hidden="true" />;
  return (
    <header
      data-nav-hide
      className="relative flex-shrink-0 bg-paper text-ink border-b-[1.5px] border-dashed border-ink/25 px-3 sm:px-4 py-2 z-20"
      style={{ backgroundImage: "var(--j-paper-grain)" }}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        {backHref ? (
          <Link href={backHref} className={headerIconButton} aria-label={backLabel}>
            {back}
          </Link>
        ) : (
          <button type="button" className={headerIconButton} onClick={onBack} aria-label={backLabel}>
            {back}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1
            className="font-display text-ink text-[17px] sm:text-[20px] leading-snug tracking-[0.02em] line-clamp-2 sm:line-clamp-1"
            title={title}
          >
            {title}
          </h1>
          {(badge || meta) && (
            <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted min-w-0 overflow-hidden whitespace-nowrap">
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

/**
 * Header chip, written in deep ink on a pale wash of the same pad: peach for code-gated, sky for free,
 * mint once unlocked (with the end time), grey ink for private.
 */
export function AccessBadge({ tone, children }: { tone: "gated" | "free" | "unlocked" | "neutral"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-px rounded-full border-[1.5px] text-micro font-semibold flex-shrink-0",
        tone === "gated" && "bg-peach/10 border-peach-deep/50 text-peach-deep",
        tone === "free" && "bg-sky/10 border-sky-deep/45 text-sky-deep",
        tone === "unlocked" && "bg-mint/10 border-mint-deep/50 text-mint-deep",
        tone === "neutral" && "bg-paper-warm border-dashed border-ink/30 text-ink-soft"
      )}
    >
      {children}
    </span>
  );
}
