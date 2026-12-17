import React from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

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
        <Star
          key={i}
          aria-hidden="true"
          className={cn("w-3 h-3", i <= full ? "fill-amber-400 text-amber-400" : "text-gray-300")}
        />
      ))}
    </span>
  );
}
