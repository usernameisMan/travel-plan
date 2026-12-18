import type { LucideIcon } from "lucide-react";
import { INK, InkDefs } from "@/components/journal";
import { cn } from "@/lib/utils";

const TONES = {
  peach: "#F2836B",
  mint: "#3FAF8F",
  sky: "#5B9BD5",
  butter: "#D99A1E",
} as const;

export type ShellStampTone = keyof typeof TONES;

/**
 * A small round rubber stamp with one icon in it: the picture on loading, error and sign-in cards.
 * Decorative only; the card's heading says what happened. It carries its own copy of the ink filter
 * (identical defs with the same ids are harmless), so it works on pages that have not drawn InkDefs.
 */
export function ShellStamp({ icon: Icon, tone = "peach", className }: { icon: LucideIcon; tone?: ShellStampTone; className?: string }) {
  const color = TONES[tone];
  return (
    <span aria-hidden="true" className={cn("inline-block h-[72px] w-[72px] -rotate-6", className)}>
      <InkDefs />
      <svg viewBox="0 0 72 72" className="h-full w-full overflow-visible">
        <g filter={INK}>
          <circle cx="36" cy="36" r="32" fill="none" stroke={color} strokeWidth="3.5" />
          <circle cx="36" cy="36" r="26" fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="3 4" />
          <Icon x={22} y={22} width={28} height={28} color={color} strokeWidth={2.4} />
        </g>
      </svg>
    </span>
  );
}
