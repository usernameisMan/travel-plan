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
import { StampGuestNote, StampProgress } from "./StopStamp";
import { TravelModeToggle } from "./TravelModeToggle";
import { customDayName, dayCount, dayTabLabel, formatDistance, formatDuration, stopCount } from "./format";
import { OVERVIEW, type TravelProfile, type ViewerDay } from "./types";
import { useRouteMap } from "./useRouteMap";
import { useStopStamps } from "./useStopStamps";

/** Phone sheet heights: the map is always above, the list grows upward */
type SheetSize = "map" | "half" | "list";
const SHEET_ORDER: SheetSize[] = ["map", "half", "list"];

export interface ViewerTab {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
}

interface RouteViewerProps {
  /** The route's own id, the same on every page that shows it: the reader's stamps are kept under it */
  routeId: number;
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
  routeId,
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
  // Pages render the viewer only for an unlocked route, so a locked one never shows stamps or progress
  const stamps = useStopStamps(String(routeId), days);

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
    if (stop) setNavTarget({ title: stop.title, lng: stop.lng, lat: stop.lat, stopId: stop.id });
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

  const activeStopId = active ? days[active.day]?.stops[active.idx]?.id : undefined;
  const stampProps =
    stamps.ready && activeStopId
      ? { stamped: stamps.isStamped(activeStopId), onToggleStamp: () => stamps.toggle(activeStopId) }
      : {};
  const navStopId = stamps.ready ? activeNav?.stopId : undefined;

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
        <div className="px-4 py-3 border-b-[1.5px] border-dashed border-ink/20">
          <ClampedText text={description} className="text-[13px] text-ink-soft leading-relaxed" />
        </div>
      )}
      {intro}
      <div className="sticky top-0 z-10 bg-paper border-b-[1.5px] border-dashed border-ink/20" style={{ backgroundImage: "var(--j-paper-grain)" }}>
        <DayTabs days={days} selected={selectedDay} onSelect={selectDay} isZh={isZh} panelId={`${layerPrefix}-stops`} />
        <div className={cn("px-3 pb-2 space-y-1.5", days.length < 2 && "pt-2")}>
          {heading && <h2 className="font-display text-[18px] text-ink leading-snug tracking-[0.02em]">{heading}</h2>}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="flex flex-wrap items-center gap-x-1.5 text-micro text-ink-muted min-w-0" aria-live="polite">
              {isOverview && <span>{dayCount(days.length, isZh)}</span>}
              {isOverview && <span aria-hidden="true">·</span>}
              <span>{stopCount(shownStops, isZh)}</span>
              {routing ? (
                <span className="inline-flex items-center gap-1 text-mint-deep">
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
          {stamps.ready && stamps.total > 0 && <StampProgress stamps={stamps} />}
          {overseasNote && profile === "transit" && (
            <p className="text-micro text-ink bg-butter/[0.18] border-[1.5px] border-dashed border-butter-deep/60 rounded-card px-2.5 py-1.5">
              {isZh
                ? "这里暂时查不到公交线路，虚线是步行参考路线；导航时可用其他地图 App 查实时班次。"
                : "Transit lines are not available here yet. Dashed lines are walking references; open another map app for live schedules."}
            </p>
          )}
        </div>
      </div>
      <div id={`${layerPrefix}-stops`} role={days.length > 1 ? "tabpanel" : undefined}>
        {stamps.isGuest && stamps.done > 0 && <StampGuestNote />}
        {currentDay?.description && (
          <p className="px-4 pt-3 text-xs text-ink-soft leading-relaxed whitespace-pre-wrap">{currentDay.description}</p>
        )}
        <StopList
          days={days}
          selectedDay={selectedDay}
          legs={legs}
          activeKey={activeKey}
          onSelectStop={selectStop}
          onNavigate={openNav}
          onSelectDay={selectDay}
          stamps={stamps}
          isZh={isZh}
        />
        {footer && <div className="px-3 pb-4">{footer}</div>}
      </div>
    </>
  );

  return (
    <div className="w-full h-full flex flex-col bg-mat text-ink overflow-hidden">
      {header}

      <div className="flex-1 min-h-0 flex flex-col-reverse md:flex-row overflow-hidden">
        {/* Panel: a bottom sheet on phones, the left column on wider screens */}
        <aside
          data-nav-hide
          aria-label={isZh ? "路线详情" : "Route details"}
          style={{ backgroundImage: "var(--j-paper-grain)" }}
          className={cn(
            // A sheet of paper: rounded top edge on phones, a column with the sheet shadow on wider screens
            "bg-paper text-ink rounded-t-[18px] md:rounded-none shadow-sheet md:shadow-[8px_0_24px_-16px_rgba(36,80,64,0.45)] flex flex-col min-h-0 overflow-hidden z-10",
            "transition-[height] duration-300 ease-out-expo motion-reduce:transition-none md:transition-none",
            "md:h-full md:w-[400px] lg:w-[420px] md:flex-shrink-0",
            sheet === "map" ? "h-[52px]" : sheet === "half" ? "h-[50%]" : "h-[calc(100%-72px)]"
          )}
        >
          {/* Phone handle: one place to resize the sheet, arrows always point the way the sheet moves */}
          <div
            className="md:hidden flex-shrink-0 h-[52px] pl-4 pr-1.5 flex items-center gap-1 border-b-[1.5px] border-dashed border-ink/20 touch-none select-none relative"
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
            <span aria-hidden="true" className="absolute top-1.5 left-1/2 -translate-x-1/2 h-1 w-9 rounded-full bg-ink/30" />
            <button
              type="button"
              onClick={() => setSheet((s) => (s === "map" ? "half" : "map"))}
              className="flex-1 min-w-0 h-11 text-left text-[13px] font-bold text-ink truncate"
            >
              {sheetSummary}
            </button>
            <button
              type="button"
              onClick={() => stepSheet(-1)}
              disabled={sheet === "map"}
              aria-label={isZh ? "收起列表，地图更大" : "Shrink the list, more map"}
              className="w-11 h-11 rounded-card flex items-center justify-center text-ink hover:bg-butter/[0.22] disabled:text-ink/25 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
            >
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepSheet(1)}
              disabled={sheet === "list"}
              aria-label={isZh ? "展开列表" : "Expand the list"}
              className="w-11 h-11 rounded-card flex items-center justify-center text-ink hover:bg-butter/[0.22] disabled:text-ink/25 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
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
                onNavigate={() => active && openNav(active.day, active.idx)}
                {...stepProps}
                {...stampProps}
              />
            </div>
          )}

          <div className={cn("flex-1 min-h-0 flex-col", spot ? "hidden md:flex" : "flex")}>
            {tabs && (
              <div
                ref={tabRowRef}
                role="tablist"
                aria-label={isZh ? "面板" : "Panel"}
                className="relative flex border-b-[1.5px] border-dashed border-ink/20 px-3 flex-shrink-0"
              >
                <span ref={tabLineRef} aria-hidden="true" className={cn(indicatorClass, "z-[1] rounded-full bg-peach")} />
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
                      "flex-1 h-11 text-[13px] border-b-2 border-transparent transition-colors inline-flex items-center justify-center gap-1.5 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep",
                      tab === t.id ? "text-ink font-bold" : "text-ink-muted font-medium hover:text-ink"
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
              {...stampProps}
              onClose={() => setActive(null)}
              onNavigate={() => active && openNav(active.day, active.idx)}
              {...stepProps}
            />
          )}

          {activeNav && (
            <InAppNavigator
              mapInstance={map}
              destination={activeNav}
              initialMode={profile}
              onClose={() => setActiveNav(null)}
              onStamp={navStopId ? () => stamps.toggle(navStopId) : undefined}
              stamped={navStopId ? stamps.isStamped(navStopId) : false}
            />
          )}

          {!activeNav && totalStops > 0 && (
            <button
              type="button"
              onClick={fitView}
              className="j-btn j-btn-paper absolute bottom-[4.5rem] left-3 z-10 !min-h-0 h-11 md:h-9 !px-3.5 !rounded-full text-xs shadow-card"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              {isOverview || days.length < 2 ? (isZh ? "看全程" : "Whole route") : isZh ? "看全天" : "Whole day"}
            </button>
          )}
        </main>
      </div>

      <NavChooserDialog target={navTarget} onClose={() => setNavTarget(null)} onStartInApp={startInApp} isZh={isZh} />
    </div>
  );
}
