import { PinMark } from "@/components/journal";
import { cn } from "@/lib/utils";

/**
 * The PlanPinGo wordmark: the peach pin-in-a-ring and the name in Fredoka, in ink.
 * compact is the slimmer one for the editor's bar.
 */
export function Wordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-ink select-none", className)}>
      <PinMark className={cn("shrink-0", compact ? "h-6 w-6" : "h-[26px] w-[26px] lg:h-[30px] lg:w-[30px]")} />
      <b
        translate="no"
        className={cn(
          "font-round font-semibold tracking-[-0.01em]",
          compact ? "text-lg" : "text-[21px] lg:text-[23px]"
        )}
      >
        PlanPinGo
      </b>
    </span>
  );
}
