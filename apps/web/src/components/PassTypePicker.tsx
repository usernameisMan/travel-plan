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

/** The one way to choose a code type: same cards, names and descriptions wherever codes are made or used */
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
    <div className={cn("space-y-1.5", className)}>
      <p id={`${groupId}-label`} className="text-sm font-medium text-gray-900">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={`${groupId}-label`}
        className={cn("grid gap-2", types.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2")}
      >
        {types.map((type) => {
          const active = value === type;
          const cost = costs?.[type];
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
                "min-h-[44px] rounded-2xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
                active ? "border-brand-500 bg-brand-50" : "border-gray-200 bg-white hover:border-brand-200"
              )}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-gray-900">{getCodeTypeName(type, isZh)}</span>
                {cost !== undefined && (
                  <span className="text-xs font-semibold text-brand-700 whitespace-nowrap tabular-nums">
                    {isZh ? `${cost} 积分 / 个` : `${cost} ${cost === 1 ? "credit" : "credits"} each`}
                  </span>
                )}
              </span>
              <span className="block text-xs text-gray-600 mt-1 leading-snug">
                {getPassDescription(type, isZh, "creator")}
              </span>
              {notes?.[type] && <span className="block text-xs text-gray-500 mt-1 tabular-nums">{notes[type]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
