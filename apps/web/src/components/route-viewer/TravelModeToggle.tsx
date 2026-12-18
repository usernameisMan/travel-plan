"use client";

import React from "react";
import { TravelModeIcon } from "@/components/TravelModeIcon";
import { cn } from "@/lib/utils";
import type { TravelProfile } from "./types";

const MODES: Array<{ id: TravelProfile; zh: string; en: string }> = [
  { id: "driving", zh: "驾车", en: "Drive" },
  { id: "transit", zh: "公交", en: "Transit" },
  { id: "walking", zh: "步行", en: "Walk" },
  { id: "cycling", zh: "骑行", en: "Bike" },
];

export const travelModeLabel = (mode: string, isZh: boolean) => {
  const m = MODES.find((x) => x.id === mode);
  return m ? (isZh ? m.zh : m.en) : mode;
};

/**
 * One travel mode control for every route page. On phones the unselected modes are icons only,
 * so the control fits beside the day totals; each still has its name for screen readers and on hover.
 */
export function TravelModeToggle({
  value,
  onChange,
  isZh,
}: {
  value: TravelProfile;
  onChange: (mode: TravelProfile) => void;
  isZh: boolean;
}) {
  return (
    <div role="group" aria-label={isZh ? "出行方式" : "Travel mode"} className="inline-flex p-0.5 rounded-control border-[1.5px] border-dashed border-ink/35 bg-paper-warm flex-shrink-0">
      {MODES.map((mode) => {
        const active = value === mode.id;
        const label = isZh ? mode.zh : mode.en;
        return (
          <button
            key={mode.id}
            type="button"
            onClick={() => onChange(mode.id)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={cn(
              "tap-area inline-flex items-center justify-center gap-1 h-8 rounded-card border-[1.5px] text-xs transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
              active
                ? "border-ink bg-paper text-ink font-bold px-2.5"
                : "border-transparent text-ink-muted font-medium hover:text-ink hover:bg-butter/[0.22] px-2 sm:px-2.5"
            )}
          >
            <TravelModeIcon mode={mode.id} />
            <span className={cn(!active && "hidden sm:inline")} aria-hidden="true">
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
