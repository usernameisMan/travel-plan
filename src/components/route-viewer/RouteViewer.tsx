"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Maximize2 } from "lucide-react";
import { LazyInAppNavigator as InAppNavigator, LazyMapboxMap as MapboxMap, preloadMap } from "@/components/mapbox/lazy";
import type { NavDestination } from "@/components/InAppNavigator";
import { ClampedText } from "@/components/ClampedText";
import { SpotDetailCard, type SpotDetailData } from "@/components/SpotDetailCard";
import { useMapStore } from "@/app/store/mapStore";
import { useLanguageStore } from "@/store/languageStore";
import { requestCompassPermission } from "@/lib/compass";
import { DAY_COLORS } from "@/lib/dayColors";
import { indicatorClass, useSlidingIndicator } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { DayTabs } from "./DayTabs";
import { NavChooserDialog, type NavTarget } from "./NavChooserDialog";
import { StopList } from "./StopList";
import { TravelModeToggle } from "./TravelModeToggle";
import { customDayName, dayCount, dayTabLabel, formatDistance, formatDuration, stopCount } from "./format";
import { OVERVIEW, type TravelProfile, type ViewerDay } from "./types";
import { useRouteMap } from "./useRouteMap";

/** Phone sheet heights: the map is always above, the list grows upward */
type SheetSize = "map" | "half" | "list";
const SHEET_ORDER: SheetSize[] = ["map", "half", "list"];

export interface ViewerTab {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
}

interface RouteViewerProps {
  days: ViewerDay[];
  description?: string;
  initialProfile: TravelProfile;
  /** The page's own top bar (ViewerHeader) */
  header: React.ReactNode;
  /** Page-specific block above the day tabs: pass end, share status */
  intro?: React.ReactNode;
  /** After the last stop, e.g. "Save a copy" on phones */
  footer?: React.ReactNode;
  /** A second panel tab next to the route, e.g. reviews */
  extraTab?: ViewerTab;
  /** Unique per page: the map's layer ids start with it */
  layerPrefix: string;
  /** Lets the page hold back things that would cut off navigation in progress */
  onNavigatingChange?: (navigating: boolean) => void;
}

/**
 * The route viewer shared by the route page, shared links and the owner's view: one set of day tabs,
 * travel modes, stop cards, navigation choices and phone layout. Pages keep their own header, access
 * rules and actions and pass them in.
 */
export function RouteViewer({
  days,
  description,
  initialProfile,
  header,
  intro,
  footer,
  extraTab,
  layerPrefix,
  onNavigatingChange,
}: RouteViewerProps) {
  const isZh = useLanguageStore((s) => s.language) === "zh";
  const map = useMapStore((s) => s.mapboxInstance);

  const [selectedDay, setSelectedDay] = useState<number>(days.length > 1 ? OVERVIEW : 0);
  const [profile, setProfile] = useState<TravelProfile>(initialProfile);
  const [active, setActive] = useState<{ day: number; idx: number } | null>(null);
  const [navTarget, setNavTarget] = useState<NavTarget | null>(null);
  const [activeNav, setActiveNav] = useState<NavDestination | null>(null);
  const [sheet, setSheet] = useState<SheetSize>("half");
  const [tab, setTab] = useState<string>("route");
  // The underline glides between the panel tabs
  const { containerRef: tabRowRef, indicatorRef: tabLineRef } = useSlidingIndicator(tab, { underline: true });

  useEffect(() => {
    preloadMap();
  }, []);

  // A refetch can shorten the route; never point past its end
  useEffect(() => {
    if (selectedDay >= days.length) setSelectedDay(days.length > 1 ? OVERVIEW : 0);
    if (active && !days[active.day]?.stops[active.idx]) setActive(null);
  }, [days, selectedDay, active]);

  useEffect(() => {
    onNavigatingChange?.(Boolean(activeNav));
  }, [activeNav, onNavigatingChange]);

  // The map changes size with the sheet: tell Mapbox once the transition is over
  useEffect(() => {
    if (!map) return;
    const timer = setTimeout(() => {
      try {
        map.resize();
      } catch {}
    }, 320);
    return () => clearTimeout(timer);
  }, [sheet, map]);

  const activeKey = active ? `${active.day}-${active.idx}` : null;

  const selectStop = useCallback(
    (day: number, idx: number) => {
      const stop = days[day]?.stops[idx];
      if (!stop) return;
      setActive({ day, idx });
      setTab("route");
      setSheet((s) => (s === "map" ? "half" : s));
      if (map) map.flyTo({ center: [stop.lng, stop.lat], zoom: Math.max(map.getZoom(), 14), duration: 600 });
    },
    [days, map]
  );

  const { legs, routing, overseasNote, fitView } = useRouteMap({
    map,
    days,
    selectedDay,
    profile,
    activeKey,
    onSelectStop: selectStop,
    isZh,
    prefix: layerPrefix,
  });

  const selectDay = (day: number) => {
    setSelectedDay(day);
    setActive(null);
  };

  const openNav = (day: number, idx: number) => {
    const stop = days[day]?.stops[idx];
    if (stop) setNavTarget({ title: stop.title, lng: stop.lng, lat: stop.lat });
  };

  const startInApp = (target: NavTarget) => {
    // Ask for the compass inside the tap, or iOS refuses
    requestCompassPermission();
    setNavTarget(null);
    setActive(null);
    setSheet("map");
    setActiveNav(target);
  };

  const spot: SpotDetailData | null = useMemo(() => {
    if (!active) return null;
    const stop = days[active.day]?.stops[active.idx];
    if (!stop) return null;
    return {
      dayIndex: active.day,
      trackIndex: active.idx,
      title: stop.title,
      type: stop.type,
      description: stop.description,
      lng: stop.lng,
      lat: stop.lat,
      dayColor: DAY_COLORS[active.day % DAY_COLORS.length],
    };
  }, [active, days]);

  const activeDayStops = active ? days[active.day]?.stops.length || 0 : 0;
  const stepProps = active
    ? {
        onPrev: active.idx > 0 ? () => selectStop(active.day, active.idx - 1) : undefined,
        onNext: active.idx < activeDayStops - 1 ? () => selectStop(active.day, active.idx + 1) : undefined,
        position: isZh
          ? `${selectedDay === OVERVIEW ? `第 ${active.day + 1} 天 · ` : ""}第 ${active.idx + 1} / ${activeDayStops} 站`
          : `${selectedDay === OVERVIEW ? `Day ${active.day + 1} · ` : ""}Stop ${active.idx + 1} of ${activeDayStops}`,
      }
    : {};

  // Totals for what is on the map right now
  const isOverview = selectedDay === OVERVIEW;
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);
  const shownStops = isOverview ? totalStops : days[selectedDay]?.stops.length || 0;
  const shownLegs = isOverview ? legs : legs.filter((l) => l.dayIndex === selectedDay);
  const totalDistance = shownLegs.reduce((s, l) => s + l.distance, 0);
  const totalDuration = shownLegs.reduce((s, l) => s + l.duration, 0);
  const currentDay = isOverview ? null : days[selectedDay];
  const heading = currentDay ? customDayName(currentDay.name) : null;

  const sheetSummary = spot
    ? spot.title
    : isOverview
    ? `${isZh ? "总览" : "All days"} · ${dayCount(days.length, isZh)} · ${stopCount(totalStops, isZh)}`
    : `${days.length > 1 ? `${dayTabLabel(selectedDay, isZh)} · ` : ""}${stopCount(shownStops, isZh)}`;

  const stepSheet = (dir: 1 | -1) =>
    setSheet((s) => SHEET_ORDER[Math.min(SHEET_ORDER.length - 1, Math.max(0, SHEET_ORDER.indexOf(s) + dir))]);

  // A short swipe on the handle moves the sheet one step
  const swipeStart = useRef<number | null>(null);
  const swiped = useRef(false);

  const tabs = extraTab ? [{ id: "route", label: isZh ? "路线" : "Route" }, extraTab] : null;

  const routePanel = (
    <>
      {description && (
        <div className="px-4 py-2.5 border-b border-gray-100">
          <ClampedText text={description} className="text-xs text-gray-700 leading-relaxed" />
        </div>
      )}
      {intro}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-100">
        <DayTabs days={days} selected={selectedDay} onSelect={selectDay} isZh={isZh} panelId={`${layerPrefix}-stops`} />
        <div className={cn("px-3 pb-2 space-y-1.5", days.length < 2 && "pt-2")}>
          {heading && <h2 className="text-sm font-bold text-gray-900 leading-snug">{heading}</h2>}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-gray-600 min-w-0" aria-live="polite">
              {isOverview && <span>{dayCount(days.length, isZh)}</span>}
              {isOverview && <span aria-hidden="true">·</span>}
              <span>{stopCount(shownStops, isZh)}</span>
              {routing ? (
                <span className="inline-flex items-center gap-1 text-brand-700">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  {isZh ? "正在算路" : "Routing"}
                </span>
              ) : (
                totalDistance > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatDistance(totalDistance, isZh)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(totalDuration, isZh)}</span>
                  </>
                )
              )}
            </p>
            <TravelModeToggle value={profile} onChange={setProfile} isZh={isZh} />
          </div>
          {overseasNote && profile === "transit" && (
            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {isZh
                ? "这里暂时查不到公交线路，虚线是步行参考路线；导航时可用其他地图 App 查实时班次。"
                : "Transit lines are not available here yet. Dashed lines are walking references; open another map app for live schedules."}
            </p>
          )}
        </div>
      </div>
      <div id={`${layerPrefix}-stops`} role={days.length > 1 ? "tabpanel" : undefined}>
        {currentDay?.description && (
          <p className="px-4 pt-3 text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">{currentDay.description}</p>
        )}
        <StopList
          days={days}
          selectedDay={selectedDay}
          legs={legs}
          activeKey={activeKey}
          onSelectStop={selectStop}
          onNavigate={openNav}
          onSelectDay={selectDay}
          isZh={isZh}
        />
        {footer && <div className="px-3 pb-4">{footer}</div>}
      </div>
    </>
  );

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden">
      {header}

      <div className="flex-1 min-h-0 flex flex-col-reverse md:flex-row overflow-hidden">
        {/* Panel: a bottom sheet on phones, the left column on wider screens */}
        <aside
          data-nav-hide
          aria-label={isZh ? "路线详情" : "Route details"}
          className={cn(
            "bg-white border-t md:border-t-0 md:border-r border-gray-200 flex flex-col min-h-0 overflow-hidden z-10",
            "transition-[height] duration-300 ease-out-expo motion-reduce:transition-none md:transition-none",
            "md:h-full md:w-[400px] lg:w-[420px] md:flex-shrink-0",
            sheet === "map" ? "h-[52px]" : sheet === "half" ? "h-[50%]" : "h-[calc(100%-72px)]"
          )}
        >
          {/* Phone handle: one place to resize the sheet, arrows always point the way the sheet moves */}
          <div
            className="md:hidden flex-shrink-0 h-[52px] pl-4 pr-1.5 flex items-center gap-1 border-b border-gray-100 touch-none select-none relative"
            onPointerDown={(e) => {
              swipeStart.current = e.clientY;
              swiped.current = false;
            }}
            onPointerUp={(e) => {
              if (swipeStart.current == null) return;
              const dy = e.clientY - swipeStart.current;
              swipeStart.current = null;
              if (Math.abs(dy) > 24) {
                swiped.current = true;
                stepSheet(dy < 0 ? 1 : -1);
              }
            }}
            onClickCapture={(e) => {
              // A swipe that ends on a button is not also a tap
              if (swiped.current) {
                swiped.current = false;
                e.stopPropagation();
                e.preventDefault();
              }
            }}
          >
            <span aria-hidden="true" className="absolute top-1.5 left-1/2 -translate-x-1/2 h-1 w-9 rounded-full bg-gray-300" />
            <button
              type="button"
              onClick={() => setSheet((s) => (s === "map" ? "half" : "map"))}
              className="flex-1 min-w-0 h-11 text-left text-xs font-semibold text-gray-800 truncate"
            >
              {sheetSummary}
            </button>
            <button
              type="button"
              onClick={() => stepSheet(-1)}
              disabled={sheet === "map"}
              aria-label={isZh ? "收起列表，地图更大" : "Shrink the list, more map"}
              className="w-11 h-11 rounded-xl flex items-center justify-center text-brand-700 disabled:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepSheet(1)}
              disabled={sheet === "list"}
              aria-label={isZh ? "展开列表" : "Expand the list"}
              className="w-11 h-11 rounded-xl flex items-center justify-center text-brand-700 disabled:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <ChevronUp className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Phones: an open stop takes over the sheet, with previous / next */}
          {spot && (
            <div className="md:hidden flex-1 min-h-0">
              <SpotDetailCard
                variant="sheet"
                spot={spot}
                onClose={() => setActive(null)}
                onNavigate={(s) => setNavTarget({ title: s.title, lng: s.lng, lat: s.lat })}
                {...stepProps}
              />
            </div>
          )}

          <div className={cn("flex-1 min-h-0 flex-col", spot ? "hidden md:flex" : "flex")}>
            {tabs && (
              <div
                ref={tabRowRef}
                role="tablist"
                aria-label={isZh ? "面板" : "Panel"}
                className="relative flex border-b border-gray-200 px-3 flex-shrink-0"
              >
                <span ref={tabLineRef} aria-hidden="true" className={cn(indicatorClass, "z-[1] rounded-full bg-brand-600")} />
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`${layerPrefix}-tab-${t.id}`}
                    aria-selected={tab === t.id}
                    data-indicator-active={tab === t.id}
                    aria-controls={`${layerPrefix}-panel-${t.id}`}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      "flex-1 h-11 text-xs font-semibold border-b-2 transition-colors inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600",
                      tab === t.id ? "border-transparent text-brand-700" : "border-transparent text-gray-600 hover:text-gray-900"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
              role={tabs ? "tabpanel" : undefined}
              id={tabs ? `${layerPrefix}-panel-${tab}` : undefined}
              aria-labelledby={tabs ? `${layerPrefix}-tab-${tab}` : undefined}
            >
              {tab === "route" || !extraTab ? routePanel : extraTab.content}
            </div>
          </div>
        </aside>

        {/* Map */}
        <main className="flex-1 relative min-h-0">
          <MapboxMap
            className="w-full h-full"
            readOnly
            autoGeolocate={false}
            onAddOneMarker={() => {}}
            onLoadMap={() => {}}
            openCreateMarkerDialog={() => {}}
            createMarkerDialogIsOpen={false}
          />

          {spot && (
            <SpotDetailCard
              spot={spot}
              mapInstance={map}
              variant="floating"
              hideOnMobile
              onClose={() => setActive(null)}
              onNavigate={(s) => setNavTarget({ title: s.title, lng: s.lng, lat: s.lat })}
              {...stepProps}
            />
          )}

          {activeNav && (
            <InAppNavigator mapInstance={map} destination={activeNav} initialMode={profile} onClose={() => setActiveNav(null)} />
          )}

          {!activeNav && totalStops > 0 && (
            <button
              type="button"
              onClick={fitView}
              className="absolute bottom-[4.5rem] left-3 z-10 h-10 md:h-8 px-3 rounded-full bg-white border border-brand-100 shadow-md text-[11px] md:text-xs font-semibold text-brand-800 hover:bg-brand-50 flex items-center gap-1.5 transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
            >
              <Maximize2 className="w-3.5 h-3.5 text-brand-600" aria-hidden="true" />
              {isOverview || days.length < 2 ? (isZh ? "看全程" : "Whole route") : isZh ? "看全天" : "Whole day"}
            </button>
          )}
        </main>
      </div>

      <NavChooserDialog target={navTarget} onClose={() => setNavTarget(null)} onStartInApp={startInApp} isZh={isZh} />
    </div>
  );
}
