"use client";

import React, { useRef } from "react";
import { DAY_COLORS } from "@/lib/dayColors";
import { cn } from "@/lib/utils";
import { dayTabLabel } from "./format";
import { OVERVIEW, type ViewerDay } from "./types";

interface Props {
  days: ViewerDay[];
  selected: number;
  onSelect: (day: number) => void;
  isZh: boolean;
  /** id of the panel the tabs control */
  panelId: string;
}

/**
 * Overview + one tab per day, the same on every route page. A single-day route has nothing to switch,
 * so it shows no tabs at all.
 */
export function DayTabs({ days, selected, onSelect, isZh, panelId }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  if (days.length < 2) return null;

  const options = [OVERVIEW, ...days.map((_, i) => i)];
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);

  // Arrow keys move between tabs, as screen-reader users expect from a tablist
  const handleKeyDown = (e: React.KeyboardEvent) => {
    const at = options.indexOf(selected);
    let next = -2;
    if (e.key === "ArrowRight") next = options[(at + 1) % options.length];
    else if (e.key === "ArrowLeft") next = options[(at - 1 + options.length) % options.length];
    else if (e.key === "Home") next = options[0];
    else if (e.key === "End") next = options[options.length - 1];
    if (next === -2) return;
    e.preventDefault();
    onSelect(next);
    requestAnimationFrame(() => {
      listRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
    });
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={isZh ? "按天查看" : "Days"}
      onKeyDown={handleKeyDown}
      className="flex min-w-0 items-center gap-1.5 overflow-x-auto scrollbar-hide px-3 py-1.5"
    >
      {options.map((day) => {
        const active = day === selected;
        const count = day === OVERVIEW ? totalStops : days[day].stops.length;
        return (
          <button
            key={day}
            type="button"
            role="tab"
            data-day={day}
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(day)}
            className={cn(
              "tap-area h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
              active ? "bg-brand-600 text-white shadow-sm" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            )}
          >
            {/* The day's trail colour with a white ring, so day 1's blue still shows on the blue tab */}
            {day !== OVERVIEW && (
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(15,23,42,0.15)]"
                style={{ backgroundColor: DAY_COLORS[day % DAY_COLORS.length] }}
              />
            )}
            {day === OVERVIEW ? (isZh ? "总览" : "All days") : dayTabLabel(day, isZh)}
            <span className={cn("tabular-nums", active ? "text-white/85" : "text-gray-600")}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
