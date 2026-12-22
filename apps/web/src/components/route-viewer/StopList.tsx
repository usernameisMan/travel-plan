"use client";

import React, { useState } from "react";
import { ChevronRight, Clock, DoorOpen, Lightbulb, MapPin, Navigation, Ticket } from "lucide-react";
import type { TransitStep } from "@/components/traveTracks";
import { PhotoCount } from "@/components/SpotPhotos";
import { TravelModeIcon } from "@/components/TravelModeIcon";
import { getMarkerLabel } from "@/constant";
import { DAY_COLORS } from "@/lib/dayColors";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { cn } from "@/lib/utils";
import { customDayName, dayTabLabel, formatDistance, formatDuration, stopCount } from "./format";
import { StampButton, StampMark } from "./StopStamp";
import { OVERVIEW, type ViewerDay, type ViewerLeg } from "./types";
import type { StopStamps } from "./useStopStamps";

interface Props {
  days: ViewerDay[];
  selectedDay: number;
  legs: ViewerLeg[];
  activeKey: string | null;
  onSelectStop: (dayIndex: number, stopIndex: number) => void;
  onNavigate: (dayIndex: number, stopIndex: number) => void;
  onSelectDay: (dayIndex: number) => void;
  stamps: StopStamps;
  isZh: boolean;
}

const chip =
  "inline-flex items-center gap-1 text-micro text-ink-soft bg-paper-warm border border-ink/15 rounded-md px-1.5 py-0.5 max-w-full";

/** Keyboard focus in the journal world: a sky-deep ring */
const focusRing = "focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

function stepText(step: TransitStep, isZh: boolean): string {
  if (isZh && step.text) return step.text;
  if (step.type === "walk") return isZh ? `步行 ${Math.round(step.distance || 0)} 米` : `Walk ${Math.round(step.distance || 0)} m`;
  const stops = step.stops ? (isZh ? `，${step.stops} 站` : `, ${step.stops} stop${step.stops === 1 ? "" : "s"}`) : "";
  const line = step.line || step.text || "";
  return step.from || step.to ? `${line}: ${step.from || ""} → ${step.to || ""}${stops}` : line;
}

function LegConnector({ leg, isZh }: { leg?: ViewerLeg; isZh: boolean }) {
  const [open, setOpen] = useState(false);
  if (!leg) {
    return <div aria-hidden="true" className="ml-[26px] h-3 border-l-2 border-dashed border-ink/25" />;
  }
  const hasSteps = Boolean(leg.steps?.length);
  const content = (
    <>
      <TravelModeIcon mode={leg.mode} />
      {leg.summary && <span className="font-semibold text-sky-deep">{leg.summary}</span>}
      <span className="font-semibold text-ink">{formatDuration(leg.duration, isZh)}</span>
      <span className="text-ink/40" aria-hidden="true">·</span>
      <span>{formatDistance(leg.distance, isZh)}</span>
      {leg.cost ? (
        <>
          <span className="text-ink/40" aria-hidden="true">·</span>
          <span>¥{leg.cost}</span>
        </>
      ) : null}
      {leg.fallback && <span className="text-ink-muted">{isZh ? "（步行参考）" : "(walking reference)"}</span>}
      {hasSteps && (
        <span className="text-mint-deep font-semibold ml-0.5">
          {open ? (isZh ? "收起" : "Hide") : isZh ? "换乘详情" : "Steps"}
        </span>
      )}
    </>
  );
  const pill =
    "inline-flex flex-wrap items-center gap-1.5 text-micro text-ink-soft bg-paper-warm border-[1.5px] border-dashed border-ink/25 rounded-card px-2.5 py-1 text-left";
  return (
    <div className="ml-[26px] border-l-2 border-dashed border-ink/25 pl-3.5 py-1.5">
      {hasSteps ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(pill, "tap-area hover:border-solid hover:border-ink/60 hover:bg-butter/[0.18]", focusRing)}
        >
          {content}
        </button>
      ) : (
        <span className={pill}>{content}</span>
      )}
      {open && leg.steps && (
        <div className="mt-1.5 p-2.5 rounded-card bg-paper-warm border-[1.5px] border-ink/15 space-y-1.5 text-micro text-ink-soft">
          {leg.steps.map((st, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <TravelModeIcon mode={st.type} className="mt-0.5 text-ink" />
              <span className="leading-snug">{stepText(st, isZh)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NavButton({ title, onClick, isZh, small }: { title: string; onClick: () => void; isZh: boolean; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "tap-area rounded-card border-[1.5px] border-ink bg-paper text-ink hover:bg-butter/[0.3] flex items-center justify-center flex-shrink-0 transition-colors",
        focusRing,
        small ? "w-8 h-8" : "w-9 h-9"
      )}
      title={isZh ? "导航前往" : "Navigate"}
      aria-label={isZh ? `导航前往${title}` : `Navigate to ${title}`}
    >
      <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

/** The stops of one day as cards with travel legs between them, or every day grouped (overview) */
export function StopList({ days, selectedDay, legs, activeKey, onSelectStop, onNavigate, onSelectDay, stamps, isZh }: Props) {
  if (selectedDay === OVERVIEW) {
    return (
      // The day sections arrive in order, in step with the pins on the map
      <div className="p-3 space-y-3 stagger-in">
        {days.map((day, dIdx) => {
          const color = DAY_COLORS[dIdx % DAY_COLORS.length];
          const name = customDayName(day.name);
          return (
            <section key={day.id || dIdx} className="rounded-card border-[1.5px] border-ink/20 bg-paper overflow-hidden">
              <button
                type="button"
                onClick={() => onSelectDay(dIdx)}
                className="w-full flex items-center justify-between gap-2 px-3.5 min-h-11 py-2 border-b-[1.5px] border-dashed border-ink/20 hover:bg-butter/[0.18] transition-colors text-left focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span aria-hidden="true" className="w-1.5 h-5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                  <span className="text-sm font-bold text-ink truncate">
                    {dayTabLabel(dIdx, isZh)}
                    {name && <span className="font-semibold text-ink-soft"> · {name}</span>}
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-micro font-medium text-ink-muted flex-shrink-0">
                  {stopCount(day.stops.length, isZh)}
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
              {day.description && <p className="px-3.5 pt-2 text-micro text-ink-muted line-clamp-2">{day.description}</p>}
              <ol className="p-2 space-y-1">
                {day.stops.map((stop, sIdx) => {
                  const active = activeKey === `${dIdx}-${sIdx}`;
                  return (
                    <li
                      key={stop.id}
                      onClick={() => onSelectStop(dIdx, sIdx)}
                      className={cn(
                        "flex items-center gap-2.5 pl-2.5 pr-1.5 min-h-11 rounded-card border-[1.5px] cursor-pointer transition-colors",
                        active ? "border-ink bg-butter/[0.22]" : "border-transparent hover:bg-paper-warm"
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-full text-paper font-round text-xs font-semibold tabular-nums flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: color }}
                      >
                        {sIdx + 1}
                      </span>
                      <button
                        type="button"
                        className={cn("text-[13px] font-semibold text-ink flex-1 min-w-0 text-left truncate rounded", focusRing)}
                      >
                        {stop.title}
                      </button>
                      {stamps.isStamped(stop.id) && <StampMark />}
                      <PhotoCount count={parseMarkerDescription(stop.description).images?.length} />
                      <span className="text-micro text-ink-muted flex-shrink-0">{getMarkerLabel(stop.type, isZh ? "zh" : "en")}</span>
                      <NavButton title={stop.title} onClick={() => onNavigate(dIdx, sIdx)} isZh={isZh} small />
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    );
  }

  const day = days[selectedDay];
  if (!day || day.stops.length === 0) {
    return (
      <div className="text-center py-10 text-ink-muted">
        <MapPin className="w-8 h-8 mx-auto mb-2 text-ink/35" aria-hidden="true" />
        <p className="text-xs">{isZh ? "这一天还没有站点" : "No stops on this day"}</p>
      </div>
    );
  }
  const color = DAY_COLORS[selectedDay % DAY_COLORS.length];

  return (
    // Keyed by day: switching days lists the new day's stops in order while their pins drop on the map
    <ol key={selectedDay} className="p-3 stagger-in">
      {day.stops.map((stop, idx) => {
        const meta = parseMarkerDescription(stop.description);
        const active = activeKey === `${selectedDay}-${idx}`;
        const leg = legs.find((l) => l.dayIndex === selectedDay && l.fromIndex === idx);
        return (
          <li key={stop.id}>
            <div
              onClick={() => onSelectStop(selectedDay, idx)}
              className={cn(
                "cursor-pointer rounded-card border-[1.5px] bg-paper p-3 transition-[border-color,box-shadow,background-color] duration-200",
                active
                  ? "border-ink bg-butter/[0.14] shadow-card"
                  : "border-ink/20 hover:border-ink/60 hover:shadow-card"
              )}
            >
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full text-paper font-round text-sm font-semibold tabular-nums flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: color }}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-[15px] leading-snug text-ink min-w-0 pt-0.5">
                      <button
                        type="button"
                        className={cn("max-w-full text-left line-clamp-2 rounded", focusRing)}
                      >
                        <span className="sr-only">{isZh ? `第 ${idx + 1} 站：` : `Stop ${idx + 1}: `}</span>
                        {stop.title}
                      </button>
                    </h3>
                    <span className="mt-0.5 text-micro font-medium text-ink-soft border border-dashed border-ink/35 rounded-full px-2 py-px flex-shrink-0">
                      {getMarkerLabel(stop.type, isZh ? "zh" : "en")}
                    </span>
                  </div>
                  {meta.summary && <p className="text-xs text-ink-soft line-clamp-2 mt-1 leading-relaxed">{meta.summary}</p>}
                  {(meta.images?.length || meta.ticket || meta.duration || meta.entrance || meta.tips) && (
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      <PhotoCount count={meta.images?.length} className="mr-1" />
                      {meta.ticket && (
                        <span className={chip}>
                          <Ticket className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                          <span className="truncate">{meta.ticket}</span>
                        </span>
                      )}
                      {meta.duration && (
                        <span className={chip}>
                          <Clock className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                          <span className="truncate">{meta.duration}</span>
                        </span>
                      )}
                      {meta.entrance && (
                        <span className={chip}>
                          <DoorOpen className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                          <span className="truncate">{meta.entrance}</span>
                        </span>
                      )}
                      {meta.tips && (
                        <span className={chip}>
                          <Lightbulb className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                          {isZh ? "有贴士" : "Tips"}
                        </span>
                      )}
                    </div>
                  )}
                  {stamps.ready && (
                    <div className="mt-2">
                      <StampButton title={stop.title} stamped={stamps.isStamped(stop.id)} onToggle={() => stamps.toggle(stop.id)} />
                    </div>
                  )}
                </div>
                <NavButton title={stop.title} onClick={() => onNavigate(selectedDay, idx)} isZh={isZh} />
              </div>
            </div>
            {idx < day.stops.length - 1 && <LegConnector leg={leg} isZh={isZh} />}
          </li>
        );
      })}
    </ol>
  );
}
