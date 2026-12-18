"use client";

import React, { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  LazyInAppNavigator as InAppNavigator,
  LazyMapboxMap as MapboxMap,
  getMapboxLib,
  preloadMap,
} from "@/components/mapbox/lazy";
import { fetchMapboxRoute, warmMapboxLegs } from "@/components/mapbox/directions";
import TravelTracks, { RouteLegStat, type TravelTracksActions } from "@/components/traveTracks";
import CreateMarkerDialog from "@/components/dialogs/createMarkerDialog";
import { useMapStore } from "@/app/store/mapStore";
import type mapboxgl from "mapbox-gl";
import { cloneDeep } from "@/lib/cloneDeep";
import { plural } from "@/lib/plural";
import { legKey, matchLegs, stopsSignature, type RouteLeg } from "@/lib/routeLegs";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { RestoreDraftDialog } from "@/components/RestoreDraftDialog";
import { readOfflineCopy } from "@/lib/offlineTrips";
import {
  adoptTripDraft,
  clearTripDraft,
  clearTripDraftKey,
  findTripDraft,
  writeTripDraft,
  type FoundTripDraft,
} from "@/lib/tripDraft";
import { reverseGeocode } from "@/lib/reverseGeocode";
import { UnsavedChangesDialog } from "@/components/UnsavedChangesDialog";
import { DayTrack } from "@/components/traveTracks/Track";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { getAccessLabel, getShareMode } from "@/lib/access";
import { http, API_BASE_URL } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useSearchParams } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import AiPlanner from "@/components/AiPlanner";
import { SpotDetailCard, SpotDetailData } from "@/components/SpotDetailCard";
import { QuickPinsManager, type QuickMarkerItem } from "@/components/QuickPinsManager";
import type { NavDestination } from "@/components/InAppNavigator";
import { requestCompassPermission } from "@/lib/compass";
import { parseMarkerDescription, hasRichGuideMeta, keepGuideMeta } from "@/lib/markerMeta";
import { createMarkerIconElement, pressMarker, setMarkerSelected } from "@/lib/placeTypes";
import { MAP_INK, MAP_PAPER, dayColor as dayDeep, dayInk } from "@/lib/dayColors";
import { dropPin, prefersReducedMotion } from "@/lib/motion";
import { getAvailableMapApps, openInMapApp } from "@/lib/mapUtils";
import { toast } from "@/components/ui/toaster";
import { OPEN_ADD_MENU_EVENT } from "@/components/mapbox/events";
import { Plus, Maximize2, ChevronUp, ChevronDown, Save, Share2, Pencil, Loader2, ArrowLeft } from "lucide-react";
import { SignInGate } from "@/components/SignInGate";
import { journalButtonClass } from "@/components/journal";

// Note icon for markers that carry guide details (markers are plain DOM, outside React)
const GUIDE_ICON_SVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="${MAP_INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h4"/></svg>`;

/** The ink casing under every leg (DESIGN.md "地图"); a transit leg keeps it solid so its dashes sit on an ink line */
const CASING_OPACITY = 0.88;

function haversineKm(a: { lng: string; lat: string }, b: { lng: string; lat: string }): number {
  const R = 6371;
  const lat1 = (parseFloat(a.lat) * Math.PI) / 180;
  const lat2 = (parseFloat(b.lat) * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((parseFloat(b.lng) - parseFloat(a.lng)) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pathTotalKm<T extends { location: { lng: string; lat: string } }>(items: T[]): number {
  let sum = 0;
  for (let i = 0; i < items.length - 1; i++) {
    sum += haversineKm(items[i].location, items[i + 1].location);
  }
  return sum;
}

// Nearest-neighbor + 2-opt TSP keeping stop 0 as starting anchor
function optimizeStopsOrder<T extends { location: { lng: string; lat: string } }>(items: T[]): T[] {
  if (items.length < 3) return items;
  const remaining = items.slice(1);
  const route: T[] = [items[0]];
  while (remaining.length > 0) {
    const last = route[route.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(last.location, remaining[i].location);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    route.push(remaining.splice(bestIdx, 1)[0]);
  }
  // 2-opt refinement (anchor index 0 fixed)
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const before =
          haversineKm(route[i - 1].location, route[i].location) +
          (j + 1 < route.length ? haversineKm(route[j].location, route[j + 1].location) : 0);
        const after =
          haversineKm(route[i - 1].location, route[j].location) +
          (j + 1 < route.length ? haversineKm(route[i].location, route[j + 1].location) : 0);
        if (after + 0.01 < before) {
          const reversed = route.slice(i, j + 1).reverse();
          route.splice(i, j - i + 1, ...reversed);
          improved = true;
        }
      }
    }
  }
  return route;
}

// The page sits on the site's cutting mat (body), so loading needs no background of its own
const EditorLoading = ({ label }: { label: string }) => (
  <div className="w-full h-full flex flex-col items-center justify-center gap-3" role="status">
    <Loader2 className="w-7 h-7 text-peach-deep animate-spin" aria-hidden="true" />
    <p className="text-sm font-medium text-ink-soft">{label}</p>
  </div>
);

/** Keyboard focus in the journal world: a sky-deep ring */
const focusRing = "focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

/** A control floating on the map (DESIGN.md "地图"): paper, a 1.5px ink line, butter wash on hover */
const mapControl = cn(
  "border-[1.5px] border-ink bg-paper text-ink shadow-card hover:bg-butter/[0.22] transition-colors",
  focusRing
);

// Height of the sheet when only its handle and title row show; matches h-[78px] below
const SHEET_PEEK_PX = 78;

const TravelPlanWithSearchParams = () => {
  const { isAuthenticated, isLoading, user, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const currentTrackRef = useRef<any>({});
  // el scales on hover; icon is the stamp itself, which is pressed and recoloured when selected
  const markersMapRef = useRef<
    Map<string, { marker: mapboxgl.Marker; el: HTMLDivElement; labelEl: HTMLDivElement; icon: HTMLElement }>
  >(new Map());
  const routeAbortRef = useRef<AbortController | null>(null);
  const routeLegsRef = useRef<Map<string, RouteLeg<RouteLegStat>>>(new Map());
  const stopsSignatureRef = useRef("");

  const [tracks, setTracks] = useState<DayTrack[]>([]);
  const [createMarkerDialogIsOpen, setOpenCreateMarkerDialog] = useState<boolean>(false);
  const [dialogPreset, setDialogPreset] = useState<{
    mode: "create" | "edit";
    title?: string;
    description?: string;
    type?: string;
    editTarget?: { dayIndex: number; trackIndex: number };
  }>({ mode: "create" });

  const [transportMode, setTransportMode] = useState<string>("driving");
  const [pendingDrawMode, setPendingDrawMode] = useState<string | null>(null);
  const [isRouting, setIsRouting] = useState<boolean>(false);
  const [routeLegStats, setRouteLegStats] = useState<Record<string, RouteLegStat>>({});

  const [currentDayIndex, setCurrentDayIndex] = useState<number>(0);
  const [showAllDaysOnMap, setShowAllDaysOnMap] = useState<boolean>(false);
  // Lets routes that finish later pick up the day filter in effect at that moment
  const isDayVisibleRef = useRef<(dayIndex: number) => boolean>(() => true);
  isDayVisibleRef.current = (dayIndex) => showAllDaysOnMap || dayIndex === currentDayIndex;
  const [activeMarkerKey, setActiveMarkerKey] = useState<string | null>(null);
  // Markers redrawn while a stop is selected show it selected straight away
  const activeMarkerKeyRef = useRef<string | null>(null);
  activeMarkerKeyRef.current = activeMarkerKey;
  const [hoveredMarkerKey, setHoveredMarkerKey] = useState<string | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<SpotDetailData | null>(null);
  const [activeNavDest, setActiveNavDest] = useState<NavDestination | null>(null);

  const [isInitialized, setIsInitialized] = useState(false);
  const [mobileSheetSnap, setMobileSheetSnap] = useState<"peek" | "half" | "full">("half");
  const mobileSheetSnapRef = useRef(mobileSheetSnap);
  mobileSheetSnapRef.current = mobileSheetSnap;
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetDrag = useRef<{
    startY: number;
    startHeight: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  } | null>(null);
  const [isSheetDragging, setIsSheetDragging] = useState(false);
  const [hasInitializedMap, setHasInitializedMap] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const searchParams = useSearchParams();
  const packetId = searchParams.get("packetId");
  const openAiFromQuery = searchParams.get("ai") === "true";
  const initialAiPrompt = searchParams.get("prompt") || "";

  const [currentPacket, setCurrentPacket] = useState<any>(null);
  const [packetName, setPacketName] = useState<string>("");
  const [packetDescription, setPacketDescription] = useState<string>("");

  // Download the map while login and plan data are still loading
  useEffect(() => {
    preloadMap();
  }, []);

  const [loadError, setLoadError] = useState<LoadErrorKind | null>(null);

  // Unsaved edits also live on this device: phones drop background tabs without any warning
  const draftOwner = user?.sub || "";
  const [foundDraft, setFoundDraft] = useState<FoundTripDraft | null>(null);
  const saveDraftRef = useRef(() => {});
  saveDraftRef.current = () => {
    if (!hasUnsavedChanges || !draftOwner || foundDraft) return;
    writeTripDraft(draftOwner, packetId, {
      savedAt: Date.now(),
      baseUpdatedAt: currentPacket?.updatedAt,
      name: packetName,
      description: packetDescription,
      days: tracks,
    });
  };

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const timer = setTimeout(() => saveDraftRef.current(), 400);
    return () => clearTimeout(timer);
  }, [hasUnsavedChanges, tracks, packetName, packetDescription]);

  useEffect(() => {
    // iOS fires these, but not beforeunload, when the app goes to the background
    const save = () => saveDraftRef.current();
    const saveWhenHidden = () => document.visibilityState === "hidden" && save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", saveWhenHidden);
    };
  }, []);

  // This tab's own draft: cleared after saving or leaving without saving
  const forgetDraft = () => {
    if (draftOwner) clearTripDraft(draftOwner, packetId);
    setFoundDraft(null);
  };

  // The offered draft may sit in another tab's slot (or the older shared one); only that copy is removed
  const discardFoundDraft = () => {
    if (foundDraft) clearTripDraftKey(foundDraft.key);
    setFoundDraft(null);
  };

  const restoreDraft = () => {
    if (!foundDraft) return;
    if (draftOwner) adoptTripDraft(foundDraft, draftOwner, packetId);
    const draft = foundDraft.draft;
    setTracks(draft.days);
    setPacketName(draft.name);
    setPacketDescription(draft.description);
    setCurrentDayIndex(0);
    setActiveMarkerKey(null);
    setHasInitializedMap(false);
    setHasUnsavedChanges(true);
    setFoundDraft(null);
  };

  // Warn user before leaving with unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Resize Mapbox canvas smoothly when mobile bottom sheet snaps
  useEffect(() => {
    if (!mapInstance) return;
    const timer = setTimeout(() => {
      try {
        mapInstance.resize();
      } catch {
        // ignore
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [mobileSheetSnap, mapInstance]);

  const cycleSheetSnap = () => {
    setMobileSheetSnap((prev) =>
      prev === "peek" ? "half" : prev === "half" ? "full" : "peek"
    );
  };

  const getSnapHeights = () => {
    const available = sheetRef.current?.parentElement?.clientHeight || window.innerHeight;
    return { peek: SHEET_PEEK_PX, half: available * 0.56, full: available * 0.88 };
  };

  const handleSheetTouchStart = (e: React.TouchEvent) => {
    if (!sheetRef.current) return;
    const y = e.touches[0].clientY;
    sheetDrag.current = {
      startY: y,
      startHeight: sheetRef.current.offsetHeight,
      lastY: y,
      lastTime: e.timeStamp,
      velocity: 0,
      moved: false,
    };
  };

  // The height is written straight to the element: a render per touch event would stutter
  const handleSheetTouchMove = (e: React.TouchEvent) => {
    const drag = sheetDrag.current;
    const sheet = sheetRef.current;
    if (!drag || !sheet) return;
    const y = e.touches[0].clientY;
    if (!drag.moved) {
      if (Math.abs(y - drag.startY) < 6) return;
      drag.moved = true;
      setIsSheetDragging(true);
    }
    const elapsed = e.timeStamp - drag.lastTime;
    if (elapsed > 0) drag.velocity = (y - drag.lastY) / elapsed;
    drag.lastY = y;
    drag.lastTime = e.timeStamp;
    const { peek, full } = getSnapHeights();
    sheet.style.transition = "none";
    sheet.style.height = `${Math.min(full, Math.max(peek, drag.startHeight + drag.startY - y))}px`;
  };

  const handleSheetTouchEnd = (e: React.TouchEvent) => {
    const drag = sheetDrag.current;
    const sheet = sheetRef.current;
    sheetDrag.current = null;
    if (!drag?.moved || !sheet) return;

    const heights = getSnapHeights();
    const released = sheet.offsetHeight;
    // A finger that rested before lifting is not a flick
    const velocity = e.timeStamp - drag.lastTime < 80 ? drag.velocity : 0;
    const order = ["peek", "half", "full"] as const;
    let next = order.reduce((best, snap) =>
      Math.abs(heights[snap] - released) < Math.abs(heights[best] - released) ? snap : best
    );
    if (velocity < -0.4) next = order.find((snap) => heights[snap] > released + 1) ?? "full";
    if (velocity > 0.4) next = [...order].reverse().find((snap) => heights[snap] < released - 1) ?? "peek";

    // Hand the height back to the snap classes, which animate from where the finger left it
    sheet.style.transition = "";
    void sheet.offsetHeight;
    sheet.style.height = "";
    setIsSheetDragging(false);
    setMobileSheetSnap(next);
  };

  // Sync tracks when packet is saved/updated
  const handlePacketUpdate = (newPacket: any) => {
    setCurrentPacket(newPacket);
    if (newPacket?.name) setPacketName(newPacket.name);
    if (newPacket?.description) setPacketDescription(newPacket.description);

    if (newPacket?.itineraryDays && Array.isArray(newPacket.itineraryDays)) {
      const updatedTracks: DayTrack[] = newPacket.itineraryDays.map((item: any, idx: number) => ({
        ...item,
        day: item.day || `Day ${item.dayNumber || idx + 1}`,
        dayText: item.name || item.dayText || `Day ${item.dayNumber || idx + 1}`,
        description: item.description || "",
        markers:
          item.markers?.map((marker: any) => ({
            ...marker,
            location: {
              lng: String(marker?.lng ?? marker?.location?.lng ?? 0),
              lat: String(marker?.lat ?? marker?.location?.lat ?? 0),
            },
          })) || [],
      }));
      setTracks(updatedTracks);
    }
  };

  const getMarkers = useCallback(async (): Promise<any> => {
    if (!packetId) return null;
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently();
        useAuthStore.getState().setToken(token);
      }

      const data = (await http.get(`/api/packets/${packetId}`)) as any;

      if (data?.data) {
        data.data.itineraryDays =
          data.data.itineraryDays?.map((item: any, idx: number) => ({
            ...item,
            day: item.day || `Day ${item.dayNumber || idx + 1}`,
            dayText: item.name || item.dayText || `Day ${item.dayNumber || idx + 1}`,
            description: item.description || "",
            markers:
              item.markers?.map((marker: any) => ({
                ...marker,
                location: {
                  lng: String(marker?.lng ?? 0),
                  lat: String(marker?.lat ?? 0),
                },
              })) || [],
          })) || [];
      }
      return data;
    } catch (error) {
      console.error("Error fetching markers:", error);
      throw error;
    }
  }, [packetId, getAccessTokenSilently]);

  // Must stay above the loading effect. Effects run in order, and a new plan finishes loading
  // within the same pass, so resetting afterwards would leave the page uninitialized for good
  // and markers would not be drawn until the next save.
  useEffect(() => {
    setIsInitialized(false);
    setHasInitializedMap(false);
    setHasUnsavedChanges(false);
    setLoadError(null);
    setFoundDraft(null);
  }, [packetId]);

  // Wait for Auth0 before loading packet data
  useEffect(() => {
    if (isLoading || !isAuthenticated || isInitialized || loadError) return;

    const initializeTracks = async () => {
      try {
        setHasInitializedMap(false);
        const defaultDayText = language === "zh" ? "第 1 天" : "Day 1";

        if (packetId) {
          const response = await getMarkers();
          // Never open an empty editor for an existing trip: it looks lost, and saving makes a copy
          if (!response?.data) {
            setLoadError("notFound");
            return;
          }
          const savedTracks = response?.data?.itineraryDays || [];
          setCurrentPacket(response?.data || null);

          if (response?.data?.name) setPacketName(response.data.name);
          if (response?.data?.description) setPacketDescription(response.data.description);

          if (Array.isArray(savedTracks) && savedTracks.length > 0) {
            setTracks(savedTracks);
            setCurrentDayIndex(0);
          } else {
            setTracks([{ day: "Day 1", dayText: defaultDayText, description: "", markers: [] }]);
          }
        } else {
          setTracks([{ day: "Day 1", dayText: defaultDayText, description: "", markers: [] }]);
          setCurrentPacket(null);
          setPacketName("");
          setPacketDescription("");
        }
        setHasUnsavedChanges(false);
        setFoundDraft(findTripDraft(draftOwner, packetId));
        setIsInitialized(true);
      } catch (error) {
        console.error("Error initializing tracks:", error);
        setLoadError(getLoadErrorKind(error));
      }
    };

    initializeTracks();
  }, [isLoading, isAuthenticated, isInitialized, loadError, draftOwner, packetId, getMarkers, language, t.myTravelPlan, t.carefullyPlannedRoute]);

  // Inputs of the last marker draw; the map announces itself several times per load
  const drawnMarkersRef = useRef<{ map: any; tracks: any; day: number; all: boolean } | null>(null);
  /** Places drawn last time (null until the first draw, so opening a plan drops nothing) */
  const placedPinsRef = useRef<Set<string> | null>(null);

  // Cleanly remove all Mapbox Marker instances (zero leaks!)
  const clearMapMarkers = useCallback(() => {
    drawnMarkersRef.current = null;
    markersMapRef.current.forEach(({ marker }) => {
      try {
        marker.remove();
      } catch {
        // ignore if map already removed
      }
    });
    markersMapRef.current.clear();
  }, []);

  const clearRouteLayers = useCallback(() => {
    if (!mapInstance) return;
    try {
      const layers = mapInstance.getStyle()?.layers || [];
      layers.forEach((layer: any) => {
        if (layer.id.startsWith("route-segment-") || layer.id.startsWith("route-arrows-")) {
          if (mapInstance.getLayer(layer.id)) mapInstance.removeLayer(layer.id);
        }
      });
      const sources = mapInstance.getStyle()?.sources || {};
      Object.keys(sources).forEach((sourceId) => {
        if (sourceId.startsWith("route-segment-")) {
          if (mapInstance.getSource(sourceId)) mapInstance.removeSource(sourceId);
        }
      });
    } catch {
      // ignore if style not loaded yet
    }
  }, [mapInstance]);

  const addRouteLine = useCallback(
    (dayIndex: number, i: number, geometry: any, dashed: boolean) => {
      if (!mapInstance) return;
      const ink = dayInk(dayIndex);
      const segmentSourceId = `route-segment-${dayIndex}-${i}`;
      if (mapInstance.getSource(segmentSourceId)) return;
      const visibility = isDayVisibleRef.current(dayIndex) ? "visible" : "none";

      mapInstance.addSource(segmentSourceId, {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry },
      });
      mapInstance.addLayer({
        id: `route-segment-casing-${dayIndex}-${i}`,
        type: "line",
        source: segmentSourceId,
        layout: { "line-join": "round", "line-cap": "round", visibility },
        paint: {
          "line-color": MAP_INK,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5.5, 14, 7.5],
          "line-opacity": CASING_OPACITY,
        } as any,
      });
      mapInstance.addLayer({
        id: segmentSourceId,
        type: "line",
        source: segmentSourceId,
        layout: { "line-join": "round", "line-cap": "round", visibility },
        paint: {
          // The day's bright ink pressed over the casing, like a felt-pen route outlined in ink
          "line-color": ink,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 14, 4.5],
          "line-opacity": 1,
          ...(dashed ? { "line-dasharray": [2.4, 1.8] } : {}),
        } as any,
      });
      mapInstance.addLayer({
        id: `route-arrows-${dayIndex}-${i}`,
        type: "symbol",
        source: segmentSourceId,
        layout: {
          visibility,
          "symbol-placement": "line",
          "text-field": "▶",
          "text-size": 10,
          "text-allow-overlap": false,
          "text-ignore-placement": false,
          "text-keep-upright": false,
          "symbol-spacing": 110,
        },
        paint: {
          "text-color": MAP_PAPER,
          "text-halo-color": MAP_INK,
          "text-halo-width": 1.5,
        },
      });
    },
    [mapInstance]
  );

  // Put the remembered lines back on the map for the current stop order
  const redrawRouteLines = useCallback(() => {
    clearRouteLayers();
    const { stats, lines } = matchLegs(tracks, routeLegsRef.current);
    lines.forEach(({ dayIndex, index, leg }) => {
      try {
        addRouteLine(dayIndex, index, leg.geometry, leg.dashed);
      } catch {
        // Style still loading; onLoadMap draws them once it is ready
      }
    });
    return stats;
  }, [tracks, clearRouteLayers, addRouteLine]);

  // Lines follow the same day filter as markers, so a hidden day leaves nothing behind
  useEffect(() => {
    if (!mapInstance) return;
    try {
      (mapInstance.getStyle()?.layers || []).forEach((layer: any) => {
        const day = /^route-(?:segment-casing|segment|arrows)-(\d+)-\d+$/.exec(layer.id)?.[1];
        if (day === undefined) return;
        mapInstance.setLayoutProperty(
          layer.id,
          "visibility",
          isDayVisibleRef.current(Number(day)) ? "visible" : "none"
        );
      });
    } catch {
      // Style still loading; addRouteLine applies the filter when the lines are drawn
    }
  }, [mapInstance, currentDayIndex, showAllDaysOnMap]);

  // Until a route is generated, a thin dashed line shows the day's order (straight lines, not roads)
  const SKETCH_ID = "route-sketch";
  const drawRouteSketch = useCallback(() => {
    if (!mapInstance) return;
    try {
      // No isStyleLoaded() guard: it stays false while a just-added route source is still loading,
      // which is exactly when the routing run ends, so the sketch was never cleared. If the style
      // itself is not ready, addSource throws below and onLoadMap draws the sketch later.
      const day = tracks[currentDayIndex];
      const coords: [number, number][] = (day?.markers || [])
        .map((m: any) => [parseFloat(m?.location?.lng), parseFloat(m?.location?.lat)] as [number, number])
        .filter(([lng, lat]) => !Number.isNaN(lng) && !Number.isNaN(lat));
      const hasRoute = (mapInstance.getStyle()?.layers || []).some((l: any) =>
        l.id.startsWith(`route-segment-${currentDayIndex}-`)
      );
      const data: any = {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: !hasRoute && coords.length >= 2 ? coords : [] },
      };
      const source = mapInstance.getSource(SKETCH_ID) as any;
      if (source) {
        source.setData(data);
        return;
      }
      mapInstance.addSource(SKETCH_ID, { type: "geojson", data });
      mapInstance.addLayer({
        id: SKETCH_ID,
        type: "line",
        source: SKETCH_ID,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          // Only a hint of the order: a thin dashed line in the day's deep shade, no casing
          "line-color": dayDeep(currentDayIndex),
          "line-width": 2,
          "line-opacity": 0.75,
          "line-dasharray": [1.5, 2],
        },
      });
    } catch {
      // Style switching; onLoadMap draws it again
    }
  }, [mapInstance, tracks, currentDayIndex]);

  useEffect(() => {
    drawRouteSketch();
    try {
      if (mapInstance?.getLayer(SKETCH_ID)) {
        mapInstance.setPaintProperty(SKETCH_ID, "line-color", dayDeep(currentDayIndex));
      }
    } catch {
      // ignore while the style reloads
    }
  }, [drawRouteSketch, isRouting, mapInstance, currentDayIndex]);

  // Compute visible map viewport padding so Mobile Bottom Sheet never hides markers!
  const getMapPadding = useCallback(
    (snapOverride?: "peek" | "half" | "full") => {
      if (typeof window === "undefined" || window.innerWidth >= 768) {
        return { top: 80, bottom: 80, left: 60, right: 60 };
      }
      const snap = snapOverride ?? mobileSheetSnapRef.current;
      const h = mapInstance?.getContainer()?.clientHeight || window.innerHeight - 56;
      const bottomPx = snap === "peek" ? 100 : Math.round(h * 0.58);
      return { top: 112, bottom: bottomPx, left: 32, right: 32 };
    },
    [mapInstance]
  );

  /**
   * Bring the given days' places into view (F10: the map follows a day switch, a generated route and a
   * moved place). `days` defaults to the tracks in state; pass fresh ones when they were just changed.
   */
  const fitMapToDays = useCallback(
    (dayIndices: number[], opts?: { days?: DayTrack[]; keepSheet?: boolean }) => {
      const mapboxLib = getMapboxLib();
      if (!mapInstance || !mapboxLib) return;
      const source = opts?.days ?? tracks;
      const coords: [number, number][] = [];
      dayIndices.forEach((idx) => {
        source[idx]?.markers?.forEach((m: any) => {
          const lng = parseFloat(m?.location?.lng);
          const lat = parseFloat(m?.location?.lat);
          if (!Number.isNaN(lng) && !Number.isNaN(lat)) coords.push([lng, lat]);
        });
      });
      if (coords.length === 0) return;
      let snap = mobileSheetSnapRef.current;
      if (!opts?.keepSheet && snap === "full") {
        snap = "half";
        setMobileSheetSnap("half");
      }
      const padding = getMapPadding(snap);
      if (coords.length === 1) {
        mapInstance.flyTo({ center: coords[0], zoom: Math.max(mapInstance.getZoom(), 13), padding, duration: 900 });
      } else {
        const bounds = coords.reduce(
          (b, c) => b.extend(c as mapboxgl.LngLatLike),
          new mapboxLib.LngLatBounds(coords[0], coords[0])
        );
        mapInstance.fitBounds(bounds, { padding, maxZoom: 14, duration: 900 });
      }
    },
    [mapInstance, tracks, getMapPadding]
  );

  // Fit map to all markers on initial load of an existing plan
  const initializeMapPosition = useCallback(() => {
    const mapboxLib = getMapboxLib();
    if (!mapInstance || !mapboxLib || hasInitializedMap) return;

    const coords: [number, number][] = [];
    tracks.forEach((day) => {
      day.markers?.forEach((m: any) => {
        const lng = parseFloat(m?.location?.lng);
        const lat = parseFloat(m?.location?.lat);
        if (!Number.isNaN(lng) && !Number.isNaN(lat)) {
          coords.push([lng, lat]);
        }
      });
    });

    if (coords.length === 0) return;

    const padding = getMapPadding();
    if (coords.length === 1) {
      mapInstance.flyTo({ center: coords[0], zoom: 14, padding, duration: 1000 });
    } else if (coords.length > 1) {
      const bounds = coords.reduce(
        (b, c) => b.extend(c as mapboxgl.LngLatLike),
        new mapboxLib.LngLatBounds(coords[0], coords[0])
      );
      mapInstance.fitBounds(bounds, {
        padding,
        maxZoom: 14,
        duration: 1000,
      });
    }

    setHasInitializedMap(true);
  }, [mapInstance, hasInitializedMap, tracks, getMapPadding]);

  // Render smart, non-overlapping markers with Day Focus & click/hover sync
  const renderMarkers = useCallback(() => {
    if (!mapInstance || typeof mapInstance.getContainer !== "function" || !mapInstance.getContainer()) {
      return;
    }
    const mapboxLib = getMapboxLib();
    if (!mapboxLib) return;

    // Markers are DOM nodes that survive style changes, so the same inputs need no redraw
    const drawn = drawnMarkersRef.current;
    if (
      drawn &&
      drawn.map === mapInstance &&
      drawn.tracks === tracks &&
      drawn.day === currentDayIndex &&
      drawn.all === showAllDaysOnMap
    ) {
      return;
    }

    clearMapMarkers();
    drawnMarkersRef.current = { map: mapInstance, tracks, day: currentDayIndex, all: showAllDaysOnMap };

    // Every place in the plan, shown or not: a pin is new only if it was in none of the days before.
    // New pins drop onto the map; switching days or reordering moves nothing.
    const pinId = (loc: any) => `${parseFloat(loc.lng).toFixed(6)},${parseFloat(loc.lat).toFixed(6)}`;
    const placedBefore = placedPinsRef.current;
    const placedNow = new Set<string>();
    (Array.isArray(tracks) ? tracks : []).forEach((d: DayTrack) =>
      d?.markers?.forEach((m: any) => m?.location && placedNow.add(pinId(m.location)))
    );
    placedPinsRef.current = placedNow;

    if (!Array.isArray(tracks) || tracks.length === 0) return;

    const currentDayEmpty = (tracks[currentDayIndex]?.markers?.length || 0) === 0;
    tracks.forEach((dayTrack: DayTrack, dayIndex: number) => {
      const isCurrentDay = dayIndex === currentDayIndex;
      if (!isCurrentDay && !showAllDaysOnMap && !currentDayEmpty) return;

      // The deep shade carries text (badges, the spot card); paper on it keeps 4.5:1
      const dayColor = dayDeep(dayIndex);

      dayTrack?.markers?.forEach((track: any, idx: number) => {
        if (!track?.location) return;
        const lng = parseFloat(track.location.lng);
        const lat = parseFloat(track.location.lat);
        if (Number.isNaN(lng) || Number.isNaN(lat)) return;

        const key = `${dayIndex}-${idx}`;
        const meta = parseMarkerDescription(track.description);
        const hasGuide = hasRichGuideMeta(meta);

        // IMPORTANT: Do NOT set `position: relative` on the root element passed to mapboxgl.Marker,
        // because Mapbox relies on `.mapboxgl-marker { position: absolute }` to place it on the map!
        const el = document.createElement("div");
        el.className = "planpingo-marker";
        el.style.cursor = "pointer";
        // Keyboard and screen-reader access: a focusable button named after the stop
        el.setAttribute("role", "button");
        el.tabIndex = 0;
        el.setAttribute(
          "aria-label",
          language === "zh"
            ? `第 ${dayIndex + 1} 天第 ${idx + 1} 站：${track.title || ""}`
            : `Day ${dayIndex + 1}, stop ${idx + 1}: ${track.title || ""}`
        );
        el.style.opacity = isCurrentDay ? "1" : "0.6";
        el.style.zIndex = isCurrentDay ? "10" : "2";

        const inner = document.createElement("div");
        inner.style.position = "relative";
        inner.style.display = "flex";
        inner.style.flexDirection = "column";
        inner.style.alignItems = "center";
        inner.style.transition = prefersReducedMotion() ? "none" : "transform 160ms ease";

        // The place's rubber stamp with a numbered badge in the day's colour
        const iconWrap = document.createElement("div");
        iconWrap.style.position = "relative";
        iconWrap.style.width = isCurrentDay ? "38px" : "30px";
        iconWrap.style.height = isCurrentDay ? "38px" : "30px";

        const icon = createMarkerIconElement(track.type, isCurrentDay ? 38 : 30, track.title || "");
        if (activeMarkerKeyRef.current === key) setMarkerSelected(icon, true);
        iconWrap.appendChild(icon);

        // Day-coloured number in Fredoka with an ink outline, as in the route viewer
        const badge = document.createElement("div");
        badge.innerText = isCurrentDay ? String(idx + 1) : `D${dayIndex + 1}·${idx + 1}`;
        badge.setAttribute("aria-hidden", "true");
        badge.style.cssText = `position:absolute;top:-4px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:9999px;background:${dayColor};color:${MAP_PAPER};font-family:var(--j-font-round);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;display:flex;align-items:center;justify-content:center;border:1.5px solid ${MAP_INK};box-shadow:0 2px 3px -1px rgba(58,53,50,0.35);`;
        iconWrap.appendChild(badge);

        // A small paper note on stops the creator added ticket, entrance or tips to
        if (hasGuide) {
          const guideDot = document.createElement("div");
          guideDot.innerHTML = GUIDE_ICON_SVG;
          guideDot.setAttribute("aria-hidden", "true");
          guideDot.style.cssText = `position:absolute;bottom:0;left:-4px;width:16px;height:16px;display:flex;align-items:center;justify-content:center;background:${MAP_PAPER};border:1.5px solid ${MAP_INK};border-radius:9999px;`;
          iconWrap.appendChild(guideDot);
        }

        inner.appendChild(iconWrap);

        // A paper name tag with an ink outline: readable on the light base map and on satellite imagery
        const labelEl = document.createElement("div");
        labelEl.innerText = track.title || "";
        labelEl.setAttribute("aria-hidden", "true");
        labelEl.style.cssText = `margin-top:2px;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 7px;border-radius:6px;background:${MAP_PAPER};color:${MAP_INK};border:1.5px solid ${MAP_INK};font-size:11px;font-weight:600;line-height:13px;box-shadow:0 3px 6px -3px rgba(58,53,50,0.45);pointer-events:none;`;
        inner.appendChild(labelEl);

        el.appendChild(inner);

        el.addEventListener("mouseenter", () => {
          el.style.zIndex = "50";
          inner.style.transform = "scale(1.12)";
          labelEl.style.maxWidth = "220px";
        });
        el.addEventListener("mouseleave", () => {
          el.style.zIndex = isCurrentDay ? "10" : "2";
          inner.style.transform = "scale(1)";
          labelEl.style.maxWidth = "130px";
        });
        el.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            el.click();
          }
        });
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (dayIndex !== currentDayIndex) {
            setCurrentDayIndex(dayIndex);
          }
          setActiveMarkerKey(key);
          setSelectedSpot({
            dayIndex,
            trackIndex: idx,
            title: track.title,
            type: track.type,
            description: track.description,
            lng,
            lat,
            dayColor,
          });
          // On mobile, ensure bottom sheet is at half so both the marker and its SpotDetailCard are clearly visible
          setMobileSheetSnap("half");
          mapInstance.flyTo({
            center: [lng, lat],
            zoom: Math.max(mapInstance.getZoom(), 14),
            padding: getMapPadding("half"),
            duration: 700,
          });
          setTimeout(() => {
            const cardEl = document.getElementById(`stop-card-${idx}`);
            cardEl?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
        });

        const marker = new mapboxLib.Marker({
          element: el,
          anchor: "bottom",
        })
          .setLngLat([lng, lat])
          .addTo(mapInstance);
        if (placedBefore && !placedBefore.has(pinId(track.location))) dropPin(inner);

        markersMapRef.current.set(key, { marker, el: inner, labelEl, icon });
      });
    });
  }, [mapInstance, tracks, currentDayIndex, showAllDaysOnMap, clearMapMarkers, getMapPadding, language]);

  // Sync hover/active highlight from sidebar to map marker
  const pressedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    // A newly selected stop is pressed onto the map once; hovering or switching days does not press again
    const pressNow = activeMarkerKey !== null && activeMarkerKey !== pressedKeyRef.current;
    pressedKeyRef.current = activeMarkerKey;
    if (pressNow && activeMarkerKey !== null) {
      // After this commit's effects: selecting a stop on another day redraws the markers first
      const pressedKey = activeMarkerKey;
      requestAnimationFrame(() => {
        const entry = markersMapRef.current.get(pressedKey);
        if (entry) pressMarker(entry.icon);
      });
    }
    markersMapRef.current.forEach(({ marker, el, labelEl, icon }, key) => {
      setMarkerSelected(icon, key === activeMarkerKey);
      const rootEl = marker.getElement();
      const isHighlighted = key === hoveredMarkerKey || key === activeMarkerKey;
      const isCurrentDay = key.startsWith(`${currentDayIndex}-`);
      if (isHighlighted) {
        el.style.transform = "scale(1.18)";
        rootEl.style.zIndex = "60";
        rootEl.style.opacity = "1";
        labelEl.style.maxWidth = "220px";
      } else {
        el.style.transform = "scale(1)";
        rootEl.style.zIndex = isCurrentDay ? "10" : "2";
        rootEl.style.opacity = isCurrentDay ? "1" : "0.6";
        labelEl.style.maxWidth = "130px";
      }
    });
  }, [hoveredMarkerKey, activeMarkerKey, currentDayIndex]);

  const onLoadMap = useCallback(() => {
    renderMarkers();
    // Switching the map style drops every custom line
    if (routeLegsRef.current.size > 0) redrawRouteLines();
    drawRouteSketch();
    if (isInitialized) {
      initializeMapPosition();
    }
  }, [renderMarkers, redrawRouteLines, drawRouteSketch, isInitialized, initializeMapPosition]);

  useEffect(() => {
    if (!isInitialized || !mapInstance) return;
    renderMarkers();
    if (!hasInitializedMap) {
      initializeMapPosition();
    }
  }, [tracks, currentDayIndex, showAllDaysOnMap, mapInstance, isInitialized, hasInitializedMap, renderMarkers, initializeMapPosition]);

  // Clean up markers & in-flight route fetches on unmount
  useEffect(() => {
    return () => {
      clearMapMarkers();
      routeAbortRef.current?.abort();
    };
  }, [clearMapMarkers]);

  // Name found near a point dropped on the map (F25); the lookup id ignores answers for an older point
  const [suggestedTitle, setSuggestedTitle] = useState<{ value: string; loading: boolean }>({ value: "", loading: false });
  const lookupIdRef = useRef(0);

  const openCreateMarkerDialogHandle = useCallback(() => {
    // Show the type picked on the map so a wrong pick can be changed here instead of starting over
    setDialogPreset({ mode: "create", type: currentTrackRef.current?.type });
    setOpenCreateMarkerDialog(true);
    const lng = parseFloat(currentTrackRef.current?.location?.lng);
    const lat = parseFloat(currentTrackRef.current?.location?.lat);
    const lookupId = ++lookupIdRef.current;
    if (Number.isNaN(lng) || Number.isNaN(lat)) {
      setSuggestedTitle({ value: "", loading: false });
      return;
    }
    setSuggestedTitle({ value: "", loading: true });
    reverseGeocode(lng, lat, language).then((result) => {
      if (lookupId === lookupIdRef.current) setSuggestedTitle({ value: result.name, loading: false });
    });
  }, [language]);

  const handleSelectSearchPlace = useCallback(
    (place: { title: string; lng: number; lat: number; placeType: string }) => {
      // A searched place already has its name
      lookupIdRef.current += 1;
      setSuggestedTitle({ value: "", loading: false });
      currentTrackRef.current = {
        type: place.placeType,
        location: { lng: String(place.lng), lat: String(place.lat) },
      };
      // The guide text is the creator's own: the search address is not copied into it
      setDialogPreset({
        mode: "create",
        title: place.title,
        description: "",
        type: place.placeType,
      });
      setOpenCreateMarkerDialog(true);
    },
    []
  );

  const [showQuickPinsPicker, setShowQuickPinsPicker] = useState(false);
  const [isChildSaving, setIsChildSaving] = useState(false);
  const tracksActionsRef = useRef<TravelTracksActions | null>(null);
  // Floating buttons step aside while the map or the AI panel has something open over them (F11)
  const [mapOverlayOpen, setMapOverlayOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  // Phones: searching lowers the panel so the results are not cut off (F12); the old height comes back after
  const snapBeforeSearchRef = useRef<"peek" | "half" | "full" | null>(null);
  const handleSearchActiveChange = useCallback((active: boolean) => {
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    if (active) {
      if (snapBeforeSearchRef.current === null) snapBeforeSearchRef.current = mobileSheetSnapRef.current;
      setMobileSheetSnap("peek");
    } else if (snapBeforeSearchRef.current !== null) {
      const previous = snapBeforeSearchRef.current;
      snapBeforeSearchRef.current = null;
      setMobileSheetSnap((current) => (current === "peek" ? previous : current));
    }
  }, []);

  const handlePickQuickMarker = (pin: QuickMarkerItem) => {
    const lngNum = parseFloat(String(pin.lng));
    const latNum = parseFloat(String(pin.lat));
    if (Number.isNaN(lngNum) || Number.isNaN(latNum)) {
      toast.error(language === "zh" ? "这个快捷标记没有可用的位置" : "This quick pin has no usable location");
      return;
    }

    const newTracks = cloneDeep(tracks);
    if (newTracks.length === 0) {
      newTracks.push({
        day: "Day 1",
        dayText: language === "zh" ? "第 1 天" : "Day 1",
        description: "",
        markers: [],
      });
      setCurrentDayIndex(0);
    }

    const validDayIndex = Math.min(currentDayIndex, newTracks.length - 1);
    if (!Array.isArray(newTracks[validDayIndex].markers)) {
      newTracks[validDayIndex].markers = [];
    }

    newTracks[validDayIndex].markers.push({
      id: `quick-${pin.id}-${Date.now()}`,
      type: pin.type || "studio",
      location: { lng: String(lngNum), lat: String(latNum) },
      title: pin.title,
      description: pin.description || "",
      imgs: [],
      refUrls: [],
    });

    const newIdx = newTracks[validDayIndex].markers.length - 1;
    setTracks(newTracks);
    setHasUnsavedChanges(true);
    setHasInitializedMap(true);
    setActiveMarkerKey(`${validDayIndex}-${newIdx}`);
    setShowQuickPinsPicker(false);
    const targetSnap = mobileSheetSnap === "full" ? "half" : mobileSheetSnap;
    if (mobileSheetSnap === "full") {
      setMobileSheetSnap("half");
    }

    if (mapInstance) {
      mapInstance.flyTo({
        center: [lngNum, latNum],
        zoom: Math.max(mapInstance.getZoom(), 14),
        padding: getMapPadding(targetSnap),
        duration: 700,
      });
    }

    toast.success(
      language === "zh"
        ? `已将「${pin.title}」加入第 ${validDayIndex + 1} 天`
        : `Added "${pin.title}" to Day ${validDayIndex + 1}`
    );
  };

  const handleEditTrack = (dayIndex: number, trackIndex: number) => {
    const target = tracks[dayIndex]?.markers?.[trackIndex];
    if (!target) return;
    lookupIdRef.current += 1;
    setSuggestedTitle({ value: "", loading: false });
    setDialogPreset({
      mode: "edit",
      title: target.title,
      description: target.description || "",
      type: target.type,
      editTarget: { dayIndex, trackIndex },
    });
    setOpenCreateMarkerDialog(true);
  };

  const handleMarkerDialogConfirm = (title: string, description: string, type?: string) => {
    if (dialogPreset.mode === "edit" && dialogPreset.editTarget) {
      const { dayIndex, trackIndex } = dialogPreset.editTarget;
      const newTracks = cloneDeep(tracks);
      const target = newTracks[dayIndex]?.markers?.[trackIndex];
      if (target) {
        target.title = title;
        target.description = description;
        if (type) target.type = type;
        setTracks(newTracks);
        setHasUnsavedChanges(true);
        toast.success(language === "zh" ? "已更新地点，记得保存路线" : "Place updated. Remember to save the route");
      }
      return;
    }

    if (!currentTrackRef.current?.location?.lng) {
      toast.error(t.noLocationData);
      return;
    }
    if (!mapInstance) {
      toast.error(t.mapNotLoaded);
      return;
    }

    const newTracks = cloneDeep(tracks);
    if (newTracks.length === 0) {
      newTracks.push({
        day: "Day 1",
        dayText: language === "zh" ? "第 1 天" : "Day 1",
        description: "",
        markers: [],
      });
      setCurrentDayIndex(0);
    }

    const validDayIndex = Math.min(currentDayIndex, newTracks.length - 1);
    if (!Array.isArray(newTracks[validDayIndex].markers)) {
      newTracks[validDayIndex].markers = [];
    }

    const addedLng = parseFloat(String(currentTrackRef.current.location.lng));
    const addedLat = parseFloat(String(currentTrackRef.current.location.lat));

    newTracks[validDayIndex].markers.push({
      id: `pin-${Date.now()}`,
      imgs: [],
      refUrls: [],
      ...currentTrackRef.current,
      type: type || currentTrackRef.current.type || "star",
      title,
      description,
    });

    const newIdx = newTracks[validDayIndex].markers.length - 1;
    setTracks(newTracks);
    setHasUnsavedChanges(true);
    setHasInitializedMap(true);
    setActiveMarkerKey(`${validDayIndex}-${newIdx}`);
    currentTrackRef.current = {};

    const targetSnap = mobileSheetSnap === "full" ? "half" : mobileSheetSnap;
    if (mobileSheetSnap === "full") {
      setMobileSheetSnap("half");
    }
    if (!Number.isNaN(addedLng) && !Number.isNaN(addedLat)) {
      mapInstance.flyTo({
        center: [addedLng, addedLat],
        zoom: Math.max(mapInstance.getZoom(), 14),
        padding: getMapPadding(targetSnap),
        duration: 750,
      });
    }

    toast.success(language === "zh" ? `已添加「${title}」` : `Added "${title}"`);
  };

  const onAddOneMarker = useCallback((fileName: string, lng: string, lat: string) => {
    currentTrackRef.current = {
      type: fileName,
      location: { lng, lat },
    };
  }, []);

  // Unified route drawer for either single day or all days (supports Gaode Transit + Mapbox Driving/Walking/Cycling!)
  const drawRoutes = useCallback(
    async (mode: string, scope: "current" | "all") => {
      if (!mapInstance) return;

      const isTransit = mode === "transit";
      const dayIndices =
        scope === "current"
          ? [Math.min(currentDayIndex, Math.max(0, tracks.length - 1))]
          : tracks.map((_, i) => i);

      if (scope === "current") {
        const dayMarkers = tracks[dayIndices[0]]?.markers || [];
        if (dayMarkers.length < 2) {
          toast.info(t.needTwoMarkers);
          return;
        }
      }

      // Abort any previous in-flight route request
      routeAbortRef.current?.abort();
      const controller = new AbortController();
      routeAbortRef.current = controller;

      setIsRouting(true);
      clearRouteLayers();

      const nextStats: Record<string, RouteLegStat> = scope === "all" ? {} : { ...routeLegStats };
      if (scope === "all") {
        routeLegsRef.current.clear();
      } else {
        // Only this day is redrawn: forget its old legs and note that other days' lines are now hidden
        routeLegsRef.current.forEach((leg) => {
          leg.line = false;
        });
        const day = dayIndices[0];
        const stops = tracks[day]?.markers || [];
        for (let i = 0; i < stops.length - 1; i++) {
          routeLegsRef.current.delete(legKey(stops[i]?.location, stops[i + 1]?.location));
          delete nextStats[`${day}-${i}`];
        }
      }
      let transitFallbackCount = 0;

      try {
        for (const dayIndex of dayIndices) {
          const dayTracks = tracks[dayIndex]?.markers || [];
          if (dayTracks.length < 2) continue;

          // Request the day's legs together; the loop below then draws them in order.
          // Transit stays one by one because the upstream service allows 3 requests per second.
          if (!isTransit) {
            for (let i = 0; i < dayTracks.length - 1; i++) {
              const a = dayTracks[i]?.location;
              const b = dayTracks[i + 1]?.location;
              if (a && b) warmMapboxLegs(mode, [[a.lng, a.lat], [b.lng, b.lat]]);
            }
          }

          for (let i = 0; i < dayTracks.length - 1; i++) {
            if (controller.signal.aborted) return;
            const from = dayTracks[i];
            const to = dayTracks[i + 1];
            if (!from?.location || !to?.location) continue;

            try {
              let geometry: any = null;

              if (isTransit) {
                // Call our backend Gaode Integrated Transit API (supports bus, subway, transfer & fare!)
                const resp = await fetch(`${API_BASE_URL}/api/route/transit`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    origin: { lng: from.location.lng, lat: from.location.lat },
                    destination: { lng: to.location.lng, lat: to.location.lat },
                  }),
                  signal: controller.signal,
                });
                const transitRes = await resp.json();
                if (controller.signal.aborted) return;

                if (transitRes?.success && transitRes?.data?.geometry) {
                  const td = transitRes.data;
                  geometry = td.geometry;
                  nextStats[`${dayIndex}-${i}`] = {
                    distance: td.distance || 0,
                    duration: td.duration || 0,
                    mode: "transit",
                    transitSummary: td.summary,
                    transitCost: td.cost,
                    transitWalkingDistance: td.walkingDistance,
                    transitSteps: td.steps || [],
                  };
                } else {
                  // Fallback to Mapbox walking if Gaode transit has no coverage (e.g., outside China)
                  transitFallbackCount += 1;
                  const fallback = await fetchMapboxRoute("walking", [
                    [from.location.lng, from.location.lat],
                    [to.location.lng, to.location.lat],
                  ]);
                  if (controller.signal.aborted) return;
                  if (fallback) {
                    geometry = fallback.geometry;
                    nextStats[`${dayIndex}-${i}`] = {
                      distance: fallback.distance,
                      duration: fallback.duration,
                      mode: "walking",
                    };
                  }
                }
              } else {
                const route = await fetchMapboxRoute(mode, [
                  [from.location.lng, from.location.lat],
                  [to.location.lng, to.location.lat],
                ]);
                if (controller.signal.aborted) return;
                if (!route) continue;

                geometry = route.geometry;
                nextStats[`${dayIndex}-${i}`] = {
                  distance: route.distance,
                  duration: route.duration,
                  mode,
                };
              }

              if (!geometry) continue;

              // Remember the leg before drawing: if the map style is switching, it is drawn once that loads
              routeLegsRef.current.set(legKey(from.location, to.location), {
                geometry,
                dashed: isTransit,
                stat: nextStats[`${dayIndex}-${i}`],
                line: true,
              });
              addRouteLine(dayIndex, i, geometry, isTransit);
            } catch (err: any) {
              if (err?.name === "AbortError") return;
              console.error("Error generating segment", dayIndex, i, err);
            }
          }
        }

        if (!controller.signal.aborted) {
          setRouteLegStats(nextStats);
          if (scope === "all") setShowAllDaysOnMap(true);
          // Show the whole route that was just generated
          fitMapToDays(dayIndices, { keepSheet: true });
          if (isTransit && transitFallbackCount === 0) {
            toast.success(
              language === "zh"
                ? "已生成公共交通路线，点两站之间的路段可以看换乘"
                : "Transit routes ready. Tap a leg between places for transfers"
            );
          } else if (isTransit && transitFallbackCount > 0) {
            toast.info(
              language === "zh"
                ? "部分路段无公交覆盖，已自动切换步行路线"
                : "Some segments had no transit coverage and used walking"
            );
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsRouting(false);
        }
      }
    },
    [mapInstance, tracks, currentDayIndex, clearRouteLayers, addRouteLine, routeLegStats, language, t.needTwoMarkers, fitMapToDays]
  );

  const createTracksPath = useCallback((mode: string) => drawRoutes(mode, "current"), [drawRoutes]);
  const createAllTracksPath = useCallback((mode: string) => drawRoutes(mode, "all"), [drawRoutes]);

  const handleTracksChange = (newTracks: DayTrack[]) => {
    if (!Array.isArray(newTracks)) return;
    setTracks(newTracks);
    setHasUnsavedChanges(true);
  };

  // Stops were added, removed, moved or reordered: stop a running calculation for the old order
  // and drop lines and times that no longer match. Must stay before the pending-draw effect below.
  useEffect(() => {
    const signature = stopsSignature(tracks);
    if (signature === stopsSignatureRef.current) return;
    stopsSignatureRef.current = signature;
    routeAbortRef.current?.abort();
    setIsRouting(false);
    if (routeLegsRef.current.size > 0) setRouteLegStats(redrawRouteLines());
    drawRouteSketch();
  }, [tracks, redrawRouteLines, drawRouteSketch]);

  useEffect(() => {
    if (!pendingDrawMode || !mapInstance || tracks.length === 0) return;
    drawRoutes(pendingDrawMode, "all");
    setPendingDrawMode(null);
  }, [tracks, pendingDrawMode, mapInstance, drawRoutes]);

  // Apply AI-generated route (supports both Replace and Append, safely resets currentDayIndex!)
  const handleApplyAiRoute = (newTracks: DayTrack[], mode: "replace" | "append" = "replace") => {
    const previousTracks = cloneDeep(tracks);
    let finalTracks: DayTrack[];

    if (mode === "append") {
      const existingNonEmpty = tracks.filter((d) => (d.markers?.length || 0) > 0);
      const offset = existingNonEmpty.length;
      const renumbered = newTracks.map((d, i) => ({
        ...d,
        day: `Day ${offset + i + 1}`,
        dayText: d.dayText || (language === "zh" ? `第 ${offset + i + 1} 天` : `Day ${offset + i + 1}`),
      }));
      finalTracks = [...existingNonEmpty, ...renumbered];
    } else {
      const originals = new Map(
        tracks.flatMap((day) => day.markers || []).map((marker) => [marker.title.trim(), marker.description])
      );
      finalTracks = newTracks.map((day) => ({
        ...day,
        markers: day.markers.map((marker) => ({
          ...marker,
          description: keepGuideMeta(marker.description, originals.get(marker.title.trim())),
        })),
      }));
    }

    setTracks(finalTracks);
    setCurrentDayIndex(0);
    setShowAllDaysOnMap(true);
    setHasUnsavedChanges(true);

    toast.success(
      language === "zh"
        ? `已把 ${newTracks.length} 天的路线放进编辑器`
        : `Added the ${newTracks.length}-day route to the editor`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => {
          setTracks(previousTracks);
          setCurrentDayIndex(0);
        },
        duration: 6000,
      }
    );

    const mapboxLib = getMapboxLib();
    if (!mapInstance || !mapboxLib) return;

    const coords: [number, number][] = [];
    finalTracks.forEach((day) => {
      day.markers?.forEach((marker: any) => {
        const lng = parseFloat(marker.location?.lng);
        const lat = parseFloat(marker.location?.lat);
        if (!Number.isNaN(lng) && !Number.isNaN(lat)) coords.push([lng, lat]);
      });
    });
    if (coords.length === 0) return;

    const targetSnap = mobileSheetSnap === "full" ? "half" : mobileSheetSnap;
    if (mobileSheetSnap === "full") {
      setMobileSheetSnap("half");
    }
    const padding = getMapPadding(targetSnap);
    if (coords.length === 1) {
      mapInstance.flyTo({ center: coords[0], zoom: 14, padding, duration: 1000 });
    } else {
      const bounds = coords.reduce(
        (b, c) => b.extend(c as mapboxgl.LngLatLike),
        new mapboxLib.LngLatBounds(coords[0], coords[0])
      );
      mapInstance.fitBounds(bounds, {
        padding,
        maxZoom: 14,
        duration: 1000,
      });
    }

    setPendingDrawMode(transportMode || "driving");
  };

  // Delete a stop with 5-second Undo toast!
  const handleDeleteTrack = (dayIndex: number, trackIndex: number) => {
    const target = tracks[dayIndex]?.markers?.[trackIndex];
    if (!target) return;

    const snapshot = cloneDeep(tracks);
    const newTracks = cloneDeep(tracks);
    newTracks[dayIndex].markers.splice(trackIndex, 1);
    setTracks(newTracks);
    setHasUnsavedChanges(true);

    toast.info(
      language === "zh" ? `已移除「${target.title}」` : `Removed "${target.title}"`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => setTracks(snapshot),
        duration: 5000,
      }
    );
  };

  // Move a stop to another day with 5-second Undo toast
  const handleMoveTrackToDay = (fromDayIndex: number, trackIndex: number, toDayIndex: number) => {
    if (fromDayIndex === toDayIndex) return;
    const item = tracks[fromDayIndex]?.markers?.[trackIndex];
    const targetDay = tracks[toDayIndex];
    if (!item || !targetDay) return;

    const snapshot = cloneDeep(tracks);
    const newTracks = cloneDeep(tracks);
    const [moved] = newTracks[fromDayIndex].markers.splice(trackIndex, 1);
    if (!Array.isArray(newTracks[toDayIndex].markers)) newTracks[toDayIndex].markers = [];
    newTracks[toDayIndex].markers.push(moved);
    setTracks(newTracks);
    setHasUnsavedChanges(true);
    // Follow the place to its new day, in the list and on the map
    setCurrentDayIndex(toDayIndex);
    setActiveMarkerKey(`${toDayIndex}-${newTracks[toDayIndex].markers.length - 1}`);
    fitMapToDays([toDayIndex], { days: newTracks, keepSheet: true });

    toast.success(
      language === "zh"
        ? `已把「${item.title}」移到第 ${toDayIndex + 1} 天`
        : `Moved "${item.title}" to day ${toDayIndex + 1}`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => {
          setTracks(snapshot);
          setCurrentDayIndex(fromDayIndex);
          setActiveMarkerKey(null);
        },
        duration: 5000,
      }
    );
  };

  // Smart TSP route order optimization for the selected day
  const handleOptimizeDay = (dayIndex: number) => {
    const dayMarkers = tracks[dayIndex]?.markers;
    if (!Array.isArray(dayMarkers) || dayMarkers.length < 3) return;

    const beforeKm = pathTotalKm(dayMarkers);
    const optimized = optimizeStopsOrder(dayMarkers);
    const afterKm = pathTotalKm(optimized);

    const sameOrder = optimized.every((m, idx) => m === dayMarkers[idx]);
    if (sameOrder) {
      toast.info(
        language === "zh"
          ? "现在的顺序已经比较顺，不用调整"
          : "The current order is already efficient"
      );
      return;
    }

    const snapshot = cloneDeep(tracks);
    const newTracks = cloneDeep(tracks);
    newTracks[dayIndex].markers = optimized;
    setTracks(newTracks);
    setHasUnsavedChanges(true);

    const savedKm = Math.max(0, beforeKm - afterKm).toFixed(1);
    toast.success(
      language === "zh"
        ? `已重排当天顺序，约少走 ${savedKm} 公里`
        : `Reordered the day (~${savedKm} km shorter)`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => setTracks(snapshot),
        duration: 6000,
      }
    );
    setPendingDrawMode(transportMode || "driving");
  };

  // Fit map bounds to currently visible markers
  const handleFitView = () => {
    fitMapToDays(
      showAllDaysOnMap ? tracks.map((_, i) => i) : [currentDayIndex],
      { keepSheet: false }
    );
  };

  if (isLoading) {
    return <EditorLoading label={t.verifyingLoginStatus} />;
  }

  if (!isAuthenticated) {
    return (
      <SignInGate title={t.loginRequired} text={t.needToLogin} />
    );
  }

  if (loadError) {
    const viewHref = `/packets/${packetId}/view`;
    return (
      <LoadError
        kind={loadError}
        notFoundTitle={language === "zh" ? "找不到这条路线" : "Route not found"}
        notFoundText={language === "zh" ? "它可能已被删除，或者属于另一个账号。" : "It may have been deleted, or it belongs to another account."}
        onRetry={() => setLoadError(null)}
      >
        {loadError === "network" && readOfflineCopy(`packet:${packetId}`) && (
          <Button asChild variant="outline" className="h-11">
            <Link href={viewHref}>{language === "zh" ? "查看上次保存的内容" : "View the saved copy"}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="h-11">
          <Link href="/packets">{t.myTravelPlans}</Link>
        </Button>
      </LoadError>
    );
  }

  return (
    <div className={cn("w-full h-full flex flex-col overflow-hidden")}>
      <CreateMarkerDialog
        onOpenChange={setOpenCreateMarkerDialog}
        open={createMarkerDialogIsOpen}
        setCreateMarkerDialogDisplayStatus={setOpenCreateMarkerDialog}
        onconfirm={handleMarkerDialogConfirm}
        mode={dialogPreset.mode}
        initialTitle={dialogPreset.title}
        initialDescription={dialogPreset.description}
        initialType={dialogPreset.type}
        dayNumber={Math.min(currentDayIndex, Math.max(0, tracks.length - 1)) + 1}
        suggestedTitle={suggestedTitle.value}
        suggestingTitle={suggestedTitle.loading}
      />

      {/* Content Area: Desktop Split View | Mobile Unified Full Map + Draggable Bottom Sheet */}
      <div className="flex-1 relative flex md:flex-row overflow-hidden">
        {/* Travel Tracks Panel — Desktop Left Sidebar / Mobile Draggable Bottom Sheet */}
        <div
          ref={sheetRef}
          data-nav-hide
          style={{ backgroundImage: "var(--j-paper-grain)" }}
          className={cn(
            // A sheet of paper: a bottom sheet with a rounded top edge on phones, the left column on wider screens
            "md:static md:block md:flex-shrink-0 md:h-full md:w-[400px] md:rounded-none md:shadow-[8px_0_24px_-16px_rgba(36,80,64,0.45)] md:z-auto",
            "absolute bottom-0 inset-x-0 z-30 bg-paper text-ink rounded-t-[18px] shadow-sheet flex flex-col overflow-hidden transition-[height] duration-300 ease-out-expo motion-reduce:transition-none",
            mobileSheetSnap === "peek" && "h-[78px]",
            mobileSheetSnap === "half" && "h-[56%]",
            mobileSheetSnap === "full" && "h-[88%]"
          )}
        >
          {/* Mobile Bottom Sheet Drag Handle Bar (Clickable Editable Title + Publish + Save + Snap Toggle) */}
          <div
            className="md:hidden flex flex-col items-center pt-1.5 pb-2 px-3 border-b-[1.5px] border-dashed border-ink/20 flex-shrink-0 select-none touch-none cursor-grab active:cursor-grabbing"
            onTouchStart={handleSheetTouchStart}
            onTouchMove={handleSheetTouchMove}
            onTouchEnd={handleSheetTouchEnd}
            onTouchCancel={handleSheetTouchEnd}
            onClick={cycleSheetSnap}
          >
            <div className="w-9 h-1 rounded-full bg-ink/30 mb-1.5" />
            <div className="w-full flex items-center justify-between gap-1.5">
              {/* Left: Compact Text-Sized Editable Title */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  tracksActionsRef.current?.openEditPlanInfo();
                }}
                className={cn(
                  "flex flex-col items-start tap-area min-w-0 flex-1 px-1.5 py-0.5 -ml-1 rounded-card hover:bg-butter/[0.22] text-left transition-colors",
                  focusRing
                )}
                title={language === "zh" ? "修改路线名称和简介" : "Rename the route"}
              >
                <span className="flex max-w-full items-center gap-1">
                  <span className={cn("font-bold text-sm truncate", packetName ? "text-ink" : "text-ink-muted")}>
                    {packetName || t.myTravelPlan}
                  </span>
                  <Pencil className="w-3.5 h-3.5 text-ink-soft flex-shrink-0" aria-hidden="true" />
                </span>
                {/* Save state and the current day side by side (F8): the day stays visible when unsaved */}
                <span className="max-w-full truncate text-micro text-ink-muted" role="status">
                  {hasUnsavedChanges && (
                    // A caution, not an error: ink on a butter highlighter, as in the desktop header
                    <span title={language === "zh" ? "修改已暂存在这台设备上" : "Changes are kept on this device"}>
                      <span className="font-semibold text-ink bg-butter/[0.4] rounded-sm px-1">
                        {language === "zh" ? "未保存" : "Not saved"}
                      </span>
                      {" · "}
                    </span>
                  )}
                  {language === "zh"
                    ? `第 ${Math.min(currentDayIndex, Math.max(0, tracks.length - 1)) + 1} 天 · ${tracks[currentDayIndex]?.markers?.length || 0} 个地点`
                    : `Day ${Math.min(currentDayIndex, Math.max(0, tracks.length - 1)) + 1} · ${plural(tracks[currentDayIndex]?.markers?.length || 0, "place")}`}
                </span>
              </button>

              {/* Right: Prominent Publish Button + Save Button + Expand/Collapse */}
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    tracksActionsRef.current?.openPublish();
                  }}
                  className={cn(
                    "tap-area h-9 px-2.5 rounded-full text-xs font-semibold flex items-center gap-1 border-[1.5px] bg-paper text-ink hover:bg-butter/[0.22] transition-colors",
                    focusRing,
                    // Shared: a solid ink line and a deep mint icon; private: a dashed line, like an unstamped page
                    getShareMode(currentPacket) !== "private" ? "border-ink" : "border-dashed border-ink/50"
                  )}
                >
                  <Share2
                    className={cn("w-3.5 h-3.5", getShareMode(currentPacket) !== "private" && "text-mint-deep")}
                    aria-hidden="true"
                  />
                  <span>
                    {getShareMode(currentPacket) !== "private"
                      ? getAccessLabel(getShareMode(currentPacket), language === "zh")
                      : language === "zh"
                      ? "分享"
                      : "Share"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isChildSaving}
                  onClick={(e) => {
                    e.stopPropagation();
                    tracksActionsRef.current?.save();
                  }}
                  // The sheet's one primary action: peach with the key press, sinks when pressed
                  className={journalButtonClass("primary", "sm", "tap-area !min-h-0 h-9 !px-3 !gap-1 !rounded-full !text-xs")}
                >
                  {isChildSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{language === "zh" ? "保存" : "Save"}</span>
                </button>

                {/* The whole bar toggles the height; the arrow shows which way it goes */}
                <span className="flex items-center text-ink-muted pl-0.5" aria-hidden="true">
                  {mobileSheetSnap === "full" ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </span>
                <span className="sr-only">
                  {mobileSheetSnap === "full"
                    ? language === "zh"
                      ? "点标题栏收起面板"
                      : "Tap the bar to lower the panel"
                    : language === "zh"
                    ? "点标题栏展开面板"
                    : "Tap the bar to raise the panel"}
                </span>
              </div>
            </div>
          </div>

          {/* Mobile Bottom Sheet Content: seamlessly switches between Spot Detail and Itinerary List */}
          <div className={cn("flex-1 min-h-0 overflow-hidden", mobileSheetSnap === "peek" && !isSheetDragging && "hidden md:block")}>
            {/* Mobile-only Spot Detail inside Bottom Sheet */}
            {selectedSpot && (
              <div className="md:hidden h-full">
                <SpotDetailCard
                  variant="sheet"
                  spot={selectedSpot}
                  onClose={() => setSelectedSpot(null)}
                  onEdit={() => {
                    handleEditTrack(selectedSpot.dayIndex, selectedSpot.trackIndex);
                    setSelectedSpot(null);
                  }}
                  onNavigate={(spot) => {
                    requestCompassPermission();
                    setSelectedSpot(null);
                    setMobileSheetSnap("peek");
                    setActiveNavDest({ title: spot.title, lng: spot.lng, lat: spot.lat });
                  }}
                />
              </div>
            )}

            <div className={cn("h-full", selectedSpot ? "hidden md:block" : "block")}>
            <TravelTracks
              createTracksPath={createTracksPath}
              createAllTracksPath={createAllTracksPath}
              isRouting={isRouting}
              routeLegStats={routeLegStats}
              tracks={tracks}
              onTracksChange={handleTracksChange}
              onDeleteTrack={handleDeleteTrack}
              onEditTrack={handleEditTrack}
              onMoveTrackToDay={handleMoveTrackToDay}
              onOptimizeDay={handleOptimizeDay}
              currentDayIndex={currentDayIndex}
              onDaySelect={(idx) => {
                setCurrentDayIndex(idx);
                setActiveMarkerKey(null);
                fitMapToDays([idx], { keepSheet: true });
              }}
              activeMarkerKey={activeMarkerKey}
              onSelectMarker={(dayIdx, trackIdx) => {
                setActiveMarkerKey(`${dayIdx}-${trackIdx}`);
                if (mobileSheetSnap === "full") {
                  setMobileSheetSnap("half");
                }
              }}
              onHoverMarker={setHoveredMarkerKey}
              hasUnsavedChanges={hasUnsavedChanges}
              onMarkSaved={() => {
                setHasUnsavedChanges(false);
                forgetDraft();
              }}
              transportMode={transportMode}
              onTransportModeChange={setTransportMode}
              currentPacket={currentPacket}
              onPacketUpdate={handlePacketUpdate}
              packetName={packetName}
              packetDescription={packetDescription}
              onPacketNameChange={(name) => {
                setPacketName(name);
                setHasUnsavedChanges(true);
              }}
              onPacketDescriptionChange={(desc) => {
                setPacketDescription(desc);
                setHasUnsavedChanges(true);
              }}
              externalActionsRef={tracksActionsRef}
              onSavingChange={setIsChildSaving}
              onOpenQuickPins={() => setShowQuickPinsPicker(true)}
            />
            </div>
          </div>
        </div>

        {/* Map Panel — Always Live Full-Bleed on Mobile & Right Flex on Desktop */}
        <div className="flex-1 h-full overflow-hidden relative">
          <MapboxMap
            className="w-full h-full"
            onAddOneMarker={onAddOneMarker}
            onLoadMap={onLoadMap}
            createMarkerDialogIsOpen={createMarkerDialogIsOpen}
            openCreateMarkerDialog={openCreateMarkerDialogHandle}
            autoGeolocate={!packetId && !tracks.some((d) => (d.markers?.length || 0) > 0)}
            onSelectSearchPlace={handleSelectSearchPlace}
            hasPlaces={tracks.some((d) => (d.markers?.length || 0) > 0)}
            onOpenQuickPins={() => setShowQuickPinsPicker(true)}
            onOverlayChange={setMapOverlayOpen}
            onSearchActiveChange={handleSearchActiveChange}
            leadingControl={
              // Phones: the editor's way back out (desktop has it in the panel header); unsaved edits are guarded
              <Link
                href="/packets"
                aria-label={language === "zh" ? "返回我的路线" : "Back to my routes"}
                className={cn("tap-area md:hidden h-10 px-2.5 rounded-control flex items-center gap-1 text-xs font-medium", mapControl)}
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{language === "zh" ? "返回" : "Back"}</span>
              </Link>
            }
          />

          {/* Built-in 3D Turn-by-Turn In-App Navigator */}
          <InAppNavigator
            mapInstance={mapInstance}
            destination={activeNavDest}
            initialMode={(transportMode as "walking" | "driving" | "cycling" | "transit") || "walking"}
            onClose={() => setActiveNavDest(null)}
          />

          {/* Desktop Marker-Anchored Composite Spot Guide Popover (hidden on mobile where Bottom Sheet shows it) */}
          <SpotDetailCard
            spot={selectedSpot}
            mapInstance={mapInstance}
            hideOnMobile={true}
            onClose={() => setSelectedSpot(null)}
            onEdit={
              selectedSpot
                ? () => {
                    handleEditTrack(selectedSpot.dayIndex, selectedSpot.trackIndex);
                    setSelectedSpot(null);
                  }
                : undefined
            }
            onNavigate={(spot) => {
              requestCompassPermission();
              setSelectedSpot(null);
              setMobileSheetSnap("peek");
              setActiveNavDest({ title: spot.title, lng: spot.lng, lat: spot.lat });
            }}
          />

          {/* Map Controls: which days show, and fit them in view. Choosing days also brings them into view (F10). */}
          <div
            data-nav-hide
            className={cn(
              "absolute top-[3.75rem] md:top-12 left-2.5 right-2.5 md:right-auto z-20 flex flex-wrap items-center gap-1.5 pointer-events-none [&>*]:pointer-events-auto",
              (mobileSheetSnap === "full" || mapOverlayOpen) && "max-md:hidden"
            )}
          >
            {tracks.length > 1 && (
              <div className="flex items-center bg-paper rounded-full p-0.5 shadow-card border-[1.5px] border-ink text-micro sm:text-xs font-medium">
                <button
                  onClick={() => {
                    setShowAllDaysOnMap(false);
                    fitMapToDays([currentDayIndex], { keepSheet: true });
                  }}
                  aria-pressed={!showAllDaysOnMap}
                  className={cn(
                    "tap-area px-3 max-md:h-9 md:py-1 rounded-full transition-colors",
                    focusRing,
                    !showAllDaysOnMap
                      ? "bg-butter/[0.5] text-ink font-semibold"
                      : "text-ink-soft hover:text-ink hover:bg-butter/[0.18]"
                  )}
                >
                  {language === "zh" ? `只看第 ${currentDayIndex + 1} 天` : `Day ${currentDayIndex + 1} only`}
                </button>
                <button
                  onClick={() => {
                    setShowAllDaysOnMap(true);
                    fitMapToDays(tracks.map((_, i) => i), { keepSheet: true });
                  }}
                  aria-pressed={showAllDaysOnMap}
                  className={cn(
                    "tap-area px-3 max-md:h-9 md:py-1 rounded-full transition-colors",
                    focusRing,
                    showAllDaysOnMap
                      ? "bg-butter/[0.5] text-ink font-semibold"
                      : "text-ink-soft hover:text-ink hover:bg-butter/[0.18]"
                  )}
                >
                  {language === "zh" ? `全部 ${tracks.length} 天` : `All ${tracks.length} days`}
                </button>
              </div>
            )}
            {tracks.some((d) => (d.markers?.length || 0) > 0) && (
              <button
                onClick={handleFitView}
                className={cn("tap-area h-10 md:h-8 px-3 md:px-2.5 rounded-full flex items-center gap-1 text-micro sm:text-xs font-medium", mapControl)}
                title={language === "zh" ? "把显示的地点都放进视野" : "Fit the shown places in view"}
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{language === "zh" ? "看全部地点" : "Fit places"}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <RestoreDraftDialog
        draft={foundDraft?.draft ?? null}
        savedSince={Boolean(
          foundDraft?.draft.baseUpdatedAt &&
            currentPacket?.updatedAt &&
            foundDraft.draft.baseUpdatedAt !== currentPacket.updatedAt
        )}
        onRestore={restoreDraft}
        onDiscard={discardFoundDraft}
      />

      <UnsavedChangesDialog
        active={hasUnsavedChanges}
        saving={isChildSaving}
        onSave={async () => Boolean(await tracksActionsRef.current?.saveForLeave())}
        onDiscard={() => {
          setHasUnsavedChanges(false);
          forgetDraft();
        }}
      />

      {/* Quick Pins Picker Modal */}
      <QuickPinsManager
        variant="picker"
        open={showQuickPinsPicker}
        onOpenChange={setShowQuickPinsPicker}
        targetDayLabel={language === "zh" ? `第 ${currentDayIndex + 1} 天` : `Day ${currentDayIndex + 1}`}
        onPickMarker={handlePickQuickMarker}
      />

      {/* AI Route Planner */}
      <AiPlanner
        packetId={packetId}
        savedPacketId={currentPacket?.id}
        onApplyRoute={handleApplyAiRoute}
        currentTracksCount={tracks.reduce((acc, d) => acc + (d.markers?.length || 0), 0)}
        currentItinerary={tracks}
        defaultOpen={openAiFromQuery}
        initialPrompt={initialAiPrompt}
        onOpenChange={setAiPanelOpen}
        showButtonLabel={!tracks.some((d) => (d.markers?.length || 0) > 0)}
        // On phones the button rides above the bottom sheet so it never covers Save or a stop's actions
        buttonClassName={cn(
          "md:bottom-6",
          (isSheetDragging || mapOverlayOpen) && "max-md:opacity-0 max-md:pointer-events-none",
          mobileSheetSnap === "peek" && "bottom-[94px]",
          mobileSheetSnap === "half" && "bottom-[calc(56vh-1.25rem)] supports-[height:1dvh]:max-md:bottom-[calc(56dvh-1.25rem)]",
          mobileSheetSnap === "full" && (selectedSpot ? "bottom-20" : "bottom-6")
        )}
      />

      {/* Phones: add a place from the thumb zone; opens the same type menu as the + on the map */}
      {/* The only add button on phones (the map's top bar has none there) */}
      {!selectedSpot && !aiPanelOpen && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_ADD_MENU_EVENT))}
          aria-label={language === "zh" ? "添加地点" : "Add a place"}
          className={cn(
            "md:hidden fixed left-3 z-40 h-12 px-4 rounded-full border-2 border-ink bg-paper text-sm font-bold text-ink shadow-card hover:bg-butter/[0.22] flex items-center gap-1.5 transition-[opacity,background-color]",
            focusRing,
            (isSheetDragging || mapOverlayOpen) && "opacity-0 pointer-events-none",
            mobileSheetSnap === "peek" && "bottom-[94px]",
            mobileSheetSnap === "half" && "bottom-[calc(56vh-1.25rem)] supports-[height:1dvh]:bottom-[calc(56dvh-1.25rem)]",
            mobileSheetSnap === "full" && "hidden"
          )}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {language === "zh" ? "地点" : "Place"}
        </button>
      )}
    </div>
  );
};

const LoadingFallback = () => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  return (
    <EditorLoading label={t.loadingTravelPlan} />
  );
};

const TravelPlan = () => {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <TravelPlanWithSearchParams />
    </Suspense>
  );
};

export default TravelPlan;
