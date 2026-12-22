"use client";

import React, { useState } from "react";
import { Stamp } from "lucide-react";
import { LoginLink } from "@/components/LoginLink";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/store/languageStore";
import type { StopStamps } from "./useStopStamps";

/** The "been here" mark on a stop that was visited; for rows too tight for the button */
export function StampMark() {
  const t = useTranslation(useLanguageStore((s) => s.language));
  return (
    <span className="inline-flex flex-shrink-0 -rotate-6 rounded-md border-[1.5px] border-mint-deep p-0.5 text-mint-deep" title={t.stampDone}>
      <Stamp className="h-3 w-3" aria-hidden="true" />
      <span className="sr-only">{t.stampDone}</span>
    </span>
  );
}

/** Stamps a stop as visited; pressing it again takes the stamp off */
export function StampButton({ title, stamped, onToggle }: { title: string; stamped: boolean; onToggle: () => void }) {
  const t = useTranslation(useLanguageStore((s) => s.language));
  // Only a stamp pressed just now lands with the motion, not the ones already there
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        // The card around it opens the stop
        e.stopPropagation();
        setPressed(!stamped);
        onToggle();
      }}
      aria-label={(stamped ? t.stampDoneLabel : t.stampAddLabel).replace("{name}", () => title)}
      className="tap-area inline-flex h-8 items-center rounded-card focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
    >
      <span className={cn("inline-flex", stamped && pressed && "animate-stop-press")}>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-card px-2.5 py-1 text-xs transition-colors",
            stamped
              ? "-rotate-3 border-2 border-mint-deep font-bold text-mint-deep"
              : "border-[1.5px] border-dashed border-ink/40 font-medium text-ink-soft hover:border-ink hover:bg-butter/[0.22] hover:text-ink"
          )}
        >
          <Stamp className="h-3.5 w-3.5" aria-hidden="true" />
          {stamped ? t.stampDone : t.stampAdd}
        </span>
      </span>
    </button>
  );
}

/** "5 / 12 stops visited" for the whole route */
export function StampProgress({ stamps }: { stamps: StopStamps }) {
  const t = useTranslation(useLanguageStore((s) => s.language));
  const { done, total } = stamps;
  const text = (done === total ? t.stampAllDone : t.stampProgress)
    .replace("{done}", String(done))
    .replace("{total}", String(total));
  return (
    <div className="flex items-center gap-2">
      <p className="flex-shrink-0 text-micro font-semibold tabular-nums text-mint-deep" aria-live="polite">
        {text}
      </p>
      <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10">
        <span
          className="block h-full rounded-full bg-mint transition-[width] duration-300 ease-out-expo motion-reduce:transition-none"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </span>
    </div>
  );
}

/** Tells a signed-out reader that the stamps live on this device only */
export function StampGuestNote() {
  const t = useTranslation(useLanguageStore((s) => s.language));
  return (
    <p className="px-4 pt-3 text-xs leading-relaxed text-ink-muted">
      {t.stampGuestNote}{" "}
      <LoginLink className="tap-area font-semibold text-mint-deep underline-offset-2 hover:underline">{t.stampGuestLogin}</LoginLink>
    </p>
  );
}
