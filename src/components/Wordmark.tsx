import { cn } from "@/lib/utils";

/** The PlanPinGo wordmark: one deep road-sign blue, bold. Size comes from className. */
export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-bold tracking-tight text-brand-700 select-none", className)}>PlanPinGo</span>;
}
