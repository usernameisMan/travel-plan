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
import { OVERVIEW, type ViewerDay, type ViewerLeg } from "./types";

interface Props {
  days: ViewerDay[];
  selectedDay: number;
  legs: ViewerLeg[];
  activeKey: string | null;
  onSelectStop: (dayIndex: number, stopIndex: number) => void;
  onNavigate: (dayIndex: number, stopIndex: number) => void;
  onSelectDay: (dayIndex: number) => void;
  isZh: boolean;
}

const chip = "inline-flex items-center gap-1 text-[11px] text-gray-700 bg-gray-100 rounded-md px-1.5 py-0.5 max-w-full";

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
    return <div aria-hidden="true" className="ml-[11px] h-3 border-l-2 border-dashed border-gray-200" />;
  }
  const hasSteps = Boolean(leg.steps?.length);
  const content = (
    <>
      <TravelModeIcon mode={leg.mode} />
      {leg.summary && <span className="font-semibold text-brand-700">{leg.summary}</span>}
      <span className="font-medium text-gray-800">{formatDuration(leg.duration, isZh)}</span>
      <span className="text-gray-400" aria-hidden="true">·</span>
      <span>{formatDistance(leg.distance, isZh)}</span>
      {leg.cost ? (
        <>
          <span className="text-gray-400" aria-hidden="true">·</span>
          <span>¥{leg.cost}</span>
        </>
      ) : null}
      {leg.fallback && <span className="text-gray-500">{isZh ? "（步行参考）" : "(walking reference)"}</span>}
      {hasSteps && (
        <span className="text-brand-700 font-medium ml-0.5">
          {open ? (isZh ? "收起" : "Hide") : isZh ? "换乘详情" : "Steps"}
        </span>
      )}
    </>
  );
  const pill = "inline-flex flex-wrap items-center gap-1.5 text-[11px] text-gray-600 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1 text-left";
  return (
    <div className="ml-[11px] border-l-2 border-dashed border-gray-200 pl-3.5 py-1.5">
      {hasSteps ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(pill, "tap-area hover:bg-brand-50 hover:border-brand-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600")}
        >
          {content}
        </button>
      ) : (
        <span className={pill}>{content}</span>
      )}
      {open && leg.steps && (
        <div className="mt-1.5 p-2.5 rounded-xl bg-brand-50/60 border border-brand-100 space-y-1.5 text-[11px] text-gray-700">
          {leg.steps.map((st, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <TravelModeIcon mode={st.type} className="mt-0.5 text-brand-600" />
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
        "tap-area rounded-lg text-brand-700 bg-brand-50 hover:bg-brand-100 flex items-center justify-center flex-shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600",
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
export function StopList({ days, selectedDay, legs, activeKey, onSelectStop, onNavigate, onSelectDay, isZh }: Props) {
  if (selectedDay === OVERVIEW) {
    return (
      // The day sections arrive in order, in step with the pins on the map
      <div className="p-3 space-y-3 stagger-in">
        {days.map((day, dIdx) => {
          const color = DAY_COLORS[dIdx % DAY_COLORS.length];
          const name = customDayName(day.name);
          return (
            <section key={day.id || dIdx} className="rounded-2xl border border-gray-200 overflow-hidden">
              <button
                type="button"
                onClick={() => onSelectDay(dIdx)}
                className="w-full flex items-center justify-between gap-2 px-3.5 min-h-11 py-2 bg-white border-b border-gray-100 hover:bg-brand-50/50 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                  <span className="text-xs font-bold text-gray-900 truncate">
                    {dayTabLabel(dIdx, isZh)}
                    {name && <span className="font-semibold text-gray-600"> · {name}</span>}
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-gray-600 flex-shrink-0">
                  {stopCount(day.stops.length, isZh)}
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
              {day.description && <p className="px-3.5 pt-2 text-[11px] text-gray-600 line-clamp-2">{day.description}</p>}
              <ol className="p-2 space-y-1">
                {day.stops.map((stop, sIdx) => {
                  const active = activeKey === `${dIdx}-${sIdx}`;
                  return (
                    <li
                      key={stop.id}
                      onClick={() => onSelectStop(dIdx, sIdx)}
                      className={cn(
                        "flex items-center gap-2.5 pl-2.5 pr-1.5 min-h-11 rounded-xl border cursor-pointer transition-colors",
                        active ? "border-brand-400 bg-brand-50/50" : "border-transparent hover:bg-gray-50"
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="w-5 h-5 rounded-full text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: color }}
                      >
                        {sIdx + 1}
                      </span>
                      <button
                        type="button"
                        className="text-xs font-medium text-gray-900 flex-1 min-w-0 text-left truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        {stop.title}
                      </button>
                      <PhotoCount count={parseMarkerDescription(stop.description).images?.length} />
                      <span className="text-[11px] text-gray-600 flex-shrink-0">{getMarkerLabel(stop.type, isZh ? "zh" : "en")}</span>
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
      <div className="text-center py-10 text-gray-500">
        <MapPin className="w-8 h-8 mx-auto mb-2 text-gray-400" aria-hidden="true" />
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
                "cursor-pointer rounded-xl border bg-white p-3 transition",
                active ? "border-brand-400 ring-2 ring-brand-100 shadow-sm" : "border-gray-200 hover:border-brand-300 hover:shadow-sm"
              )}
            >
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5"
                  style={{ backgroundColor: color }}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm text-gray-900 min-w-0">
                      <button
                        type="button"
                        className="max-w-full text-left line-clamp-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        <span className="sr-only">{isZh ? `第 ${idx + 1} 站：` : `Stop ${idx + 1}: `}</span>
                        {stop.title}
                      </button>
                    </h3>
                    <span className="text-[11px] font-medium text-brand-700 bg-brand-50 rounded-full px-2 py-0.5 flex-shrink-0">
                      {getMarkerLabel(stop.type, isZh ? "zh" : "en")}
                    </span>
                  </div>
                  {meta.summary && <p className="text-xs text-gray-600 line-clamp-2 mt-1 leading-relaxed">{meta.summary}</p>}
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
