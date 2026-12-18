import React from "react";
import { cn } from "@/lib/utils";

// A slightly uneven five-point star, as if drawn by hand with a felt pen
const STAR_PATH =
  "M12 2.6c.4 0 .7.3.9.7l2.2 4.6 5 .7c.9.1 1.2 1.1.6 1.7l-3.7 3.5.9 5c.2.9-.8 1.5-1.5 1.1L12 17.5l-4.5 2.4c-.8.4-1.7-.2-1.5-1.1l.9-5-3.6-3.6c-.6-.6-.3-1.6.6-1.7l5-.6 2.2-4.6c.2-.4.5-.7.9-.7z";

/** One hand-drawn star: butter ink inside an ink outline when earned, a pale dashed outline when not */
export function HandStar({ on, className }: { on: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("w-3.5 h-3.5 flex-shrink-0", className)}>
      <path
        d={STAR_PATH}
        className={on ? "fill-butter stroke-ink" : "fill-paper stroke-ink/35"}
        strokeWidth={on ? 1.6 : 1.4}
        strokeLinejoin="round"
        strokeDasharray={on ? undefined : "2.2 2"}
      />
    </svg>
  );
}

/** Five stars with the unearned ones outlined, so a 3 never reads as full marks */
export function StarRating({ rating, isZh, className }: { rating: number; isZh: boolean; className?: string }) {
  const full = Math.round(rating);
  return (
    <span
      role="img"
      aria-label={isZh ? `${rating} 星（满分 5 星）` : `${rating} out of 5 stars`}
      className={cn("inline-flex items-center gap-0.5", className)}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <HandStar key={i} on={i <= full} />
      ))}
    </span>
  );
}
