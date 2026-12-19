"use client";

import React, { useId } from "react";
import { getCodeTypeName, getPassDescription, type PassType } from "@/lib/access";
import { cn } from "@/lib/utils";

interface PassTypePickerProps {
  types: PassType[];
  value: PassType;
  onChange: (type: PassType) => void;
  isZh: boolean;
  /** Visible group label; also the radiogroup's accessible name */
  label: string;
  /** Credits per code; shown under each option when given */
  costs?: Partial<Record<PassType, number>>;
  /** Extra line per option, e.g. how many unused codes are left */
  notes?: Partial<Record<PassType, string>>;
  className?: string;
}

// Same ink per code type as the homepage's code tickets: a light band on top, the deep ink for the stamp
const TYPE_INK: Record<PassType, { band: string; stamp: string }> = {
  "7day": { band: "bg-sky", stamp: "text-sky-deep" },
  "1day": { band: "bg-sky", stamp: "text-sky-deep" },
  permanent: { band: "bg-peach", stamp: "text-peach-deep" },
  creator_month: { band: "bg-mint", stamp: "text-mint-deep" },
};

/** The small round "picked" stamp pressed onto the chosen ticket */
function PickedStamp({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="20" cy="20" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2.4 2" />
      <path d="M13.5 20.5l4.2 4.2 8.8-9.4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The one way to choose a code type: same tickets, names and descriptions wherever codes are made or used */
export function PassTypePicker({ types, value, onChange, isZh, label, costs, notes, className }: PassTypePickerProps) {
  const groupId = useId();
  const optionId = (type: PassType) => `${groupId}-${type}`;

  const move = (from: PassType, step: number) => {
    const i = types.indexOf(from);
    const next = types[(i + step + types.length) % types.length];
    onChange(next);
    document.getElementById(optionId(next))?.focus();
  };

  return (
    <div className={cn("space-y-2", className)}>
      <p id={`${groupId}-label`} className="text-sm font-bold text-ink">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={`${groupId}-label`}
        className={cn("grid gap-3", types.length === 3 ? "grid-cols-1 sm:grid-cols-3" : types.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}
      >
        {types.map((type) => {
          const active = value === type;
          const cost = costs?.[type];
          const ink = TYPE_INK[type];
          return (
            <button
              key={type}
              id={optionId(type)}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(type)}
              onKeyDown={(e) => {
                const step =
                  e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                move(type, step);
              }}
              className={cn(
                "relative min-h-[44px] overflow-hidden rounded-card bg-paper px-3.5 pb-3 pt-5 text-left transition-[transform,box-shadow,border-color] duration-200 ease-out-expo",
                "focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-sky-deep",
                active
                  ? "border-2 border-ink shadow-card"
                  : "border-[1.5px] border-dashed border-ink/45 hover:-translate-y-px hover:border-solid hover:border-ink motion-reduce:hover:translate-y-0"
              )}
            >
              <span aria-hidden="true" className={cn("absolute inset-x-0 top-0 h-2", ink.band)} />
              {active && (
                <PickedStamp
                  className={cn(
                    "pointer-events-none absolute right-2 top-3.5 h-9 w-9 -rotate-12 opacity-90",
                    "motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-150 motion-safe:duration-300",
                    ink.stamp
                  )}
                />
              )}
              <span className={cn("block text-sm font-bold text-ink", active && "pr-9")}>{getCodeTypeName(type, isZh)}</span>
              {cost !== undefined && (
                <span className="mt-0.5 block whitespace-nowrap text-xs text-ink-soft">
                  <span className="font-round text-base font-semibold tabular-nums text-ink">{cost}</span>{" "}
                  {isZh ? "积分 / 人" : `${cost === 1 ? "credit" : "credits"} per person`}
                </span>
              )}
              <span className="mt-1.5 block border-t-[1.5px] border-dashed border-ink/20 pt-1.5 text-xs leading-snug text-ink-soft">
                {getPassDescription(type, isZh, "creator")}
              </span>
              {notes?.[type] && <span className="mt-1 block text-xs tabular-nums text-ink-muted">{notes[type]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
