import { Globe, KeyRound, Link2, Lock, type LucideIcon } from "lucide-react";
import { getAccessLabel, type ShareMode } from "@/lib/access";
import { cn } from "@/lib/utils";

/**
 * One ink pad per share mode, used by the share dialog and every list that shows a route's sharing.
 * Text and borders use the deep inks only (DESIGN.md: The Ink Pad Rule); the light ink is a wash.
 */
export const SHARE_MODE_INK: Record<ShareMode, { icon: LucideIcon; text: string; border: string; wash: string }> = {
  private: { icon: Lock, text: "text-ink-muted", border: "border-ink/40 border-dashed", wash: "bg-paper" },
  link: { icon: Link2, text: "text-sky-deep", border: "border-sky-deep/70", wash: "bg-sky/10" },
  free: { icon: Globe, text: "text-mint-deep", border: "border-mint-deep/70", wash: "bg-mint/10" },
  code_gated: { icon: KeyRound, text: "text-peach-deep", border: "border-peach-deep/70", wash: "bg-peach/10" },
};

/** A small stamped label saying who can open a route: 私密 / 链接分享 / 免费公开 / 凭码解锁 */
export function ShareModeBadge({
  mode,
  isZh,
  label,
  className,
}: {
  mode: ShareMode;
  isZh: boolean;
  /** Replaces the standard name, e.g. "还没分享" on the owner's own list */
  label?: string;
  className?: string;
}) {
  const ink = SHARE_MODE_INK[mode];
  const Icon = ink.icon;
  return (
    <span
      className={cn(
        "inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-code border-[1.5px] px-2 py-0.5 text-micro font-bold tracking-wide",
        ink.text,
        ink.border,
        ink.wash,
        className
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label ?? getAccessLabel(mode, isZh)}
    </span>
  );
}
