import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type WashiPattern = "stripe" | "dots" | "grid" | "mint";

/**
 * A sheet of paper on the cutting mat (DESIGN.md: The Mat-and-Paper Rule). Forms, cards and long copy
 * always sit on one. Padding is left to the caller: sheets range from postcards to full-page panels.
 */
export const Paper = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Paper(
  { className, ...props },
  ref,
) {
  return <div ref={ref} className={cn("j-paper", className)} {...props} />;
});

/**
 * A strip of washi tape holding a sheet or postcard down. Position it with className
 * (e.g. "-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3"); it never takes pointer events.
 */
export function Washi({ pattern = "stripe", className }: { pattern?: WashiPattern; className?: string }) {
  return <span aria-hidden="true" className={cn("j-washi", `j-washi-${pattern}`, className)} />;
}
