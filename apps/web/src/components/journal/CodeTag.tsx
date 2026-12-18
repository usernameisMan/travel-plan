import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** A share code written down in Fredoka on a peach wash. Only real codes go in here, not labels. */
export function CodeTag({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("j-code", className)} translate="no" {...props} />;
}
