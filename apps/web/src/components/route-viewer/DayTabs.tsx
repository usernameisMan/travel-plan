"use client";

import React from "react";
import { DAY_COLORS } from "@/lib/dayColors";
import { indicatorClass, useSlidingIndicator } from "@/lib/motion";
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
 * so it shows no tabs at all. The selection is a strip of butter highlighter outlined in ink; it slides
 * from day to day, so the switch reads as one move.
 */
export function DayTabs(props: Props) {
  if (props.days.length < 2) return null;
  return <DayTabList {...props} />;
}

function DayTabList({ days, selected, onSelect, isZh, panelId }: Props) {
  const { containerRef, indicatorRef } = useSlidingIndicator(selected);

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
    const list = e.currentTarget;
    requestAnimationFrame(() => {
      list.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
    });
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={isZh ? "按天查看" : "Days"}
      onKeyDown={handleKeyDown}
      // isolate: the sliding block sits above the dashed pills it passes over, and below every label
      className="relative isolate flex min-w-0 items-center gap-1.5 overflow-x-auto scrollbar-hide px-3 py-2"
    >
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={cn(indicatorClass, "z-[1] rounded-full border-2 border-ink bg-butter/[0.5]")}
      />
      {options.map((day) => {
        const active = day === selected;
        const count = day === OVERVIEW ? totalStops : days[day].stops.length;
        return (
          <button
            key={day}
            type="button"
            role="tab"
            data-day={day}
            data-indicator-active={active}
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(day)}
            className={cn(
              "tap-area relative h-9 px-3 rounded-full border-[1.5px] text-xs font-semibold whitespace-nowrap transition-colors duration-300 ease-out-expo inline-flex items-center flex-shrink-0 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
              active
                ? "border-transparent text-ink"
                : "border-dashed border-ink/40 bg-paper text-ink-soft hover:border-solid hover:border-ink hover:text-ink"
            )}
          >
            <span className="relative z-[2] inline-flex items-center gap-1.5">
              {/* The day's ink as a small stamp dot, ringed in ink so it shows on the highlighter too */}
              {day !== OVERVIEW && (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full ring-[1.5px] ring-ink/70 ring-offset-1 ring-offset-paper"
                  style={{ backgroundColor: DAY_COLORS[day % DAY_COLORS.length] }}
                />
              )}
              {day === OVERVIEW ? (isZh ? "总览" : "All days") : dayTabLabel(day, isZh)}
              <span className={cn("font-round font-semibold tabular-nums", active ? "text-ink" : "text-ink-muted")}>{count}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
