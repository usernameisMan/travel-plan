"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import mapboxgl from "mapbox-gl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { http, HttpError, API_BASE_URL } from "@/lib/http";
import { useMapStore } from "@/app/store/mapStore";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { downloadItineraryMarkdown } from "@/lib/exportItinerary";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useTranslation } from "@/lib/i18n";
import MapboxMap from "@/components/mapbox";
import { SpotDetailCard, type SpotDetailData } from "@/components/SpotDetailCard";
import {
  InAppNavigator,
  requestCompassPermission,
  type NavDestination,
} from "@/components/InAppNavigator";
import { getAvailableMapApps, openInMapApp, type MapApp } from "@/lib/mapUtils";
import {
  ArrowLeft,
  Eye,
  ChevronDown,
  ChevronUp,
  MapPin,
  Navigation,
  ExternalLink,
  User,
  Calendar,
  Share2,
  BookmarkPlus,
  CheckCircle,
  Download,
  Crosshair,
  Route,
  Clock,
  Ticket,
  Compass,
  Link2,
  Check,
  Loader2,
} from "lucide-react";

const DAY_COLORS = [
  "#7C3AED",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#EC4899",
  "#6366F1",
  "#14B8A6",
];

function safeGetStyle(map: mapboxgl.Map | null): ReturnType<mapboxgl.Map["getStyle"]> | null {
  if (!map) return null;
  try {
    return map.getStyle() || null;
  } catch {
    return null;
  }
}

type TravelProfile = "driving" | "walking" | "cycling" | "transit";

interface SharedMarker {
  id: string;
  title: string;
  description?: string;
  type: string;
  lng: number;
  lat: number;
  location: { lng: number; lat: number };
}

interface DayTrack {
  id?: string;
  day: string;
  dayText: string;
  description?: string;
  markers: SharedMarker[];
}

interface SharedPacket {
  id: number;
  name: string;
  description?: string;
  shareType: string;
  shareViews: number;
  author?: {
    name: string;
  };
  itineraryDays: DayTrack[];
  createdAt: string;
}

interface RouteLegInfo {
  fromIndex: number;
  toIndex: number;
  distanceMeters: number;
  durationSeconds: number;
  summary?: string;
  transitSteps?: Array<{
    type: "walk" | "subway" | "bus" | "railway";
    line?: string;
    from?: string;
    to?: string;
    stops?: number;
    distance?: number;
  }>;
  overseasFallback?: boolean;
}

function formatDistance(meters: number, lang: "zh" | "en"): string {
  if (meters < 1000) return lang === "zh" ? `${Math.round(meters)} 米` : `${Math.round(meters)} m`;
  return lang === "zh" ? `${(meters / 1000).toFixed(1)} 公里` : `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number, lang: "zh" | "en"): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return lang === "zh" ? `${mins} 分钟` : `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === "zh") return rem > 0 ? `${hrs} 小时 ${rem} 分` : `${hrs} 小时`;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

const SharedPacketPage = () => {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const params = useParams();
  const router = useRouter();
  const shareCode = params.shareCode as string;
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  const mapInstance = useMapStore((state) => state.mapboxInstance);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const [packet, setPacket] = useState<SharedPacket | null>(null);
  const [tracks, setTracks] = useState<DayTrack[]>([]);
  // -1 = Overview (All Days), 0+ = specific day index
  const [selectedDay, setSelectedDay] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Route & travel mode states
  const [travelProfile, setTravelProfile] = useState<TravelProfile>("driving");
  const [routeLegs, setRouteLegs] = useState<RouteLegInfo[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<number, boolean>>({});
  const [overseasTransitNote, setOverseasTransitNote] = useState(false);

  // Selection, SpotDetailCard, Navigation, Mobile panel
  const [activeSpot, setActiveSpot] = useState<SpotDetailData | null>(null);
  const [activeNav, setActiveNav] = useState<NavDestination | null>(null);
  const [mobilePanelCollapsed, setMobilePanelCollapsed] = useState(false);
  const [showNavChooser, setShowNavChooser] = useState(false);
  const [navChooserSpot, setNavChooserSpot] = useState<SpotDetailData | null>(null);
  const [availableMapApps, setAvailableMapApps] = useState<MapApp[]>([]);

  // Share copy & Clone dialog states
  const [copiedLink, setCopiedLink] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importSuccess, setImportSuccess] = useState(false);

  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const routeAbortRef = useRef<AbortController | null>(null);

  // Fetch shared packet
  const fetchSharedPacket = useCallback(async () => {
    if (!shareCode) return;
    try {
      setLoading(true);
      setError(null);
      const data = (await http.get(`/api/shared/${shareCode}`, {
        requiresAuth: false,
      })) as any;

      if (data?.data?.packet) {
        const packetData = data.data.packet;
        setPacket(packetData);
        if (Array.isArray(packetData.itineraryDays)) {
          const processedTracks: DayTrack[] = packetData.itineraryDays.map((item: any, idx: number) => ({
            id: item.id,
            day: item.day || `Day ${item.dayNumber || idx + 1}`,
            dayText: item.name || item.dayText || `Day ${item.dayNumber || idx + 1}`,
            description: item.description || "",
            markers: (item.markers || [])
              .map((m: any) => {
                const lng = parseFloat(String(m?.lng ?? m?.location?.lng ?? ""));
                const lat = parseFloat(String(m?.lat ?? m?.location?.lat ?? ""));
                return {
                  id: String(m.id ?? `${idx}-${Math.random()}`),
                  title: m.title || m.name || "",
                  description: m.description || "",
                  type: m.type || "scenic",
                  lng: Number.isNaN(lng) ? 0 : lng,
                  lat: Number.isNaN(lat) ? 0 : lat,
                  location: {
                    lng: Number.isNaN(lng) ? 0 : lng,
                    lat: Number.isNaN(lat) ? 0 : lat,
                  },
                };
              })
              .filter((m: SharedMarker) => !(m.lng === 0 && m.lat === 0)),
          }));
          setTracks(processedTracks);
          // Default to Overview (-1) for multi-day trips, Day 1 (0) for single-day trips
          setSelectedDay(processedTracks.length > 1 ? -1 : 0);
        }
      } else {
        setError(t.sharedPlanNotFound);
      }
    } catch (err) {
      // The creator switched this route to code-gated after sharing the link
      if (err instanceof HttpError && err.body?.code === "CODE_GATED" && err.body.packetId) {
        router.replace(`/travelPlans/${err.body.packetId}`);
        return;
      }
      console.error("Error fetching shared packet:", err);
      setError(err instanceof Error ? err.message : t.sharedPlanNotFound);
    } finally {
      setLoading(false);
    }
  }, [shareCode, t.sharedPlanNotFound, router]);

  useEffect(() => {
    fetchSharedPacket();
  }, [fetchSharedPacket]);

  useEffect(() => {
    setAvailableMapApps(getAvailableMapApps());
  }, []);

  const isOverview = selectedDay === -1;
  const currentTrack = isOverview ? undefined : tracks[selectedDay];
  const currentMarkers = useMemo(() => currentTrack?.markers || [], [currentTrack]);
  const totalStopsCount = useMemo(
    () => tracks.reduce((sum, tr) => sum + tr.markers.length, 0),
    [tracks]
  );
  const visibleMarkers = useMemo(
    () => (isOverview ? tracks.flatMap((tr) => tr.markers) : currentMarkers),
    [isOverview, tracks, currentMarkers]
  );
  const dayColor = DAY_COLORS[(isOverview ? 0 : selectedDay) % DAY_COLORS.length];

  // Track Mapbox load & style.load events reliably (never rely on isStyleLoaded() alone!)
  useEffect(() => {
    if (!mapInstance) return;
    if (mapInstance.loaded() || Boolean(safeGetStyle(mapInstance))) {
      setMapLoaded(true);
    }
    const onLoad = () => setMapLoaded(true);
    const onStyleLoad = () => {
      setMapLoaded(true);
      setStyleVersion((v) => v + 1);
    };
    mapInstance.on("load", onLoad);
    mapInstance.on("style.load", onStyleLoad);
    return () => {
      mapInstance.off("load", onLoad);
      mapInstance.off("style.load", onStyleLoad);
    };
  }, [mapInstance]);

  // Resize Mapbox canvas smoothly when mobile itinerary panel collapses/expands
  useEffect(() => {
    if (!mapInstance) return;
    const raf = requestAnimationFrame(() => {
      try {
        mapInstance.resize();
      } catch {}
    });
    const timer = setTimeout(() => {
      try {
        mapInstance.resize();
      } catch {}
    }, 340);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [mobilePanelCollapsed, mapInstance]);

  const totalDistanceMeters = useMemo(
    () => routeLegs.reduce((sum, l) => sum + (l.distanceMeters || 0), 0),
    [routeLegs]
  );
  const totalDurationSeconds = useMemo(
    () => routeLegs.reduce((sum, l) => sum + (l.durationSeconds || 0), 0),
    [routeLegs]
  );

  // Copy current share URL
  const handleCopyShareLink = useCallback(async () => {
    const url = window.location.href;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedLink(true);
      toast.success(language === "zh" ? "分享链接已复制！" : "Share link copied!");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error(language === "zh" ? "复制失败，请手动复制地址栏" : "Copy failed");
    }
  }, [language]);

  // Clone to own travel plans
  const handleConfirmImport = useCallback(async () => {
    if (!packet || !isAuthenticated) return;
    try {
      setImportLoading(true);
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently();
        useAuthStore.getState().setToken(token);
      }
      const response = (await http.post(`/api/packets/clone/${shareCode}`, {})) as any;
      if (response?.data) {
        setImportSuccess(true);
        toast.success(
          language === "zh" ? "已成功复制到「我的旅行计划」！" : "Cloned to My Travel Plans!"
        );
        setTimeout(() => {
          setShowImportDialog(false);
          router.push(`/createTravelPlan?packetId=${response.data.id}`);
        }, 1000);
      }
    } catch (err) {
      console.error("Error cloning shared plan:", err);
      toast.error(language === "zh" ? "复制行程失败，请稍后重试" : "Failed to clone travel plan");
    } finally {
      setImportLoading(false);
    }
  }, [packet, isAuthenticated, shareCode, language, getAccessTokenSilently, router]);

  // Fit bounds helper
  const fitMapToDay = useCallback(() => {
    if (!mapInstance || visibleMarkers.length === 0) return;
    if (visibleMarkers.length === 1) {
      mapInstance.flyTo({
        center: [visibleMarkers[0].lng, visibleMarkers[0].lat],
        zoom: 14,
        duration: 700,
      });
      return;
    }
    const bounds = new mapboxgl.LngLatBounds();
    visibleMarkers.forEach((m) => bounds.extend([m.lng, m.lat]));
    mapInstance.fitBounds(bounds, {
      padding: { top: 64, bottom: 64, left: 48, right: 48 },
      maxZoom: 15,
      duration: 700,
    });
  }, [mapInstance, visibleMarkers]);

  // Clear markers & route layers
  const clearMapOverlay = useCallback(() => {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    const style = safeGetStyle(mapInstance);
    if (!mapInstance || !style) return;
    const layers = style.layers || [];
    const sources = style.sources || {};
    layers.forEach((layer: any) => {
      if (layer.id.startsWith("shared-route-")) {
        try {
          mapInstance.removeLayer(layer.id);
        } catch {}
      }
    });
    Object.keys(sources).forEach((srcId) => {
      if (srcId.startsWith("shared-route-")) {
        try {
          mapInstance.removeSource(srcId);
        } catch {}
      }
    });
  }, [mapInstance]);

  // Select a spot (syncs map camera & opens SpotDetailCard)
  const handleSelectSpot = useCallback(
    (marker: SharedMarker, idx: number, shouldFly = true, explicitDayIdx?: number) => {
      const dIdx = explicitDayIdx !== undefined ? explicitDayIdx : selectedDay >= 0 ? selectedDay : 0;
      const color = DAY_COLORS[dIdx % DAY_COLORS.length];
      setActiveSpot({
        dayIndex: dIdx,
        trackIndex: idx,
        title: marker.title,
        type: marker.type,
        description: marker.description,
        lng: marker.lng,
        lat: marker.lat,
        dayColor: color,
      });
      setMobilePanelCollapsed(false);
      if (shouldFly && mapInstance) {
        mapInstance.flyTo({
          center: [marker.lng, marker.lat],
          zoom: Math.max(mapInstance.getZoom(), 14),
          duration: 600,
        });
      }
    },
    [selectedDay, mapInstance]
  );

  const handleSelectSpotRef = useRef(handleSelectSpot);
  handleSelectSpotRef.current = handleSelectSpot;

  // Trigger navigation chooser
  const openNavChooser = useCallback((spot: SpotDetailData) => {
    setNavChooserSpot(spot);
    setShowNavChooser(true);
  }, []);

  const startInAppNavigation = useCallback(async (spot: SpotDetailData) => {
    await requestCompassPermission();
    setShowNavChooser(false);
    setActiveSpot(null);
    setActiveNav({ title: spot.title, lng: spot.lng, lat: spot.lat });
    setMobilePanelCollapsed(true);
  }, []);

  // Render markers & draw routes when day, travelProfile, or map style changes
  useEffect(() => {
    if (!mapInstance || !mapLoaded || tracks.length === 0) return;

    let cancelled = false;
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;

    const addPin = (marker: SharedMarker, dIdx: number, mIdx: number, color: string) => {
      const el = document.createElement("div");
      el.style.cursor = "pointer";
      el.style.zIndex = "10";

      const wrapper = document.createElement("div");
      wrapper.style.position = "relative";
      wrapper.style.display = "flex";
      wrapper.style.flexDirection = "column";
      wrapper.style.alignItems = "center";

      const iconWrap = document.createElement("div");
      iconWrap.style.position = "relative";
      iconWrap.style.width = "38px";
      iconWrap.style.height = "38px";

      const img = document.createElement("img");
      img.src = `/markers/resized/${marker.type || "studio"}.png`;
      img.onerror = () => {
        img.onerror = null;
        img.src = "/markers/resized/studio.png";
      };
      img.alt = marker.title;
      img.style.width = "38px";
      img.style.height = "38px";
      img.style.objectFit = "contain";
      img.style.filter = "drop-shadow(0 3px 6px rgba(0,0,0,0.28))";
      iconWrap.appendChild(img);

      const badge = document.createElement("span");
      badge.textContent = isOverview ? `D${dIdx + 1}·${mIdx + 1}` : String(mIdx + 1);
      badge.style.position = "absolute";
      badge.style.top = "-4px";
      badge.style.right = isOverview ? "-14px" : "-6px";
      badge.style.minWidth = "20px";
      badge.style.height = "20px";
      badge.style.padding = "0 5px";
      badge.style.borderRadius = "9999px";
      badge.style.backgroundColor = color;
      badge.style.color = "#ffffff";
      badge.style.fontSize = "10px";
      badge.style.fontWeight = "700";
      badge.style.display = "flex";
      badge.style.alignItems = "center";
      badge.style.justifyContent = "center";
      badge.style.border = "2px solid #ffffff";
      badge.style.boxShadow = "0 2px 4px rgba(0,0,0,0.25)";
      iconWrap.appendChild(badge);

      const label = document.createElement("div");
      label.textContent = marker.title;
      label.style.marginTop = "2px";
      label.style.maxWidth = "130px";
      label.style.overflow = "hidden";
      label.style.textOverflow = "ellipsis";
      label.style.whiteSpace = "nowrap";
      label.style.padding = "2px 7px";
      label.style.borderRadius = "9999px";
      label.style.background = "rgba(17, 24, 39, 0.85)";
      label.style.color = "#ffffff";
      label.style.fontSize = "11px";
      label.style.fontWeight = "600";
      label.style.boxShadow = "0 2px 6px rgba(0,0,0,0.22)";

      wrapper.appendChild(iconWrap);
      wrapper.appendChild(label);
      el.appendChild(wrapper);

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        handleSelectSpotRef.current(marker, mIdx, false, dIdx);
      });

      const mbMarker = new mapboxgl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([marker.lng, marker.lat])
        .addTo(mapInstance);
      markersRef.current.push(mbMarker);
    };

    const drawRouteLayer = (
      srcId: string,
      geometry: any,
      color: string,
      dashed: boolean
    ) => {
      if (!geometry || !safeGetStyle(mapInstance)) return;
      try {
        if (!mapInstance.getSource(srcId)) {
          mapInstance.addSource(srcId, {
            type: "geojson",
            data: { type: "Feature", properties: {}, geometry },
          });
          mapInstance.addLayer({
            id: `${srcId}-casing`,
            type: "line",
            source: srcId,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.75 },
          });
          mapInstance.addLayer({
            id: `${srcId}-line`,
            type: "line",
            source: srcId,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": color,
              "line-width": 4.5,
              "line-opacity": 0.92,
              ...(dashed ? { "line-dasharray": [2, 1.5] } : {}),
            },
          });
          mapInstance.addLayer({
            id: `${srcId}-arrow`,
            type: "symbol",
            source: srcId,
            layout: {
              "symbol-placement": "line",
              "text-field": "▶",
              "text-size": 10,
              "symbol-spacing": 110,
              "text-keep-upright": false,
            },
            paint: {
              "text-color": "#ffffff",
              "text-halo-color": color,
              "text-halo-width": 1.5,
            },
          });
        }
      } catch {}
    };

    const renderDayOnMap = async () => {
      if (cancelled) return;
      clearMapOverlay();
      setRouteLegs([]);
      setOverseasTransitNote(false);
      setExpandedTransitLegs({});

      const dayIndices = isOverview
        ? tracks.map((_, idx) => idx)
        : tracks[selectedDay]
        ? [selectedDay]
        : [];

      // 1. Add markers for target day(s)
      dayIndices.forEach((dIdx) => {
        const color = DAY_COLORS[dIdx % DAY_COLORS.length];
        tracks[dIdx].markers.forEach((marker, mIdx) => {
          addPin(marker, dIdx, mIdx, color);
        });
      });

      // Fit bounds immediately so user sees the pins right away
      fitMapToDay();

      // 2. Fetch route segments
      const hasAnyLegs = dayIndices.some((dIdx) => tracks[dIdx].markers.length >= 2);
      if (!hasAnyLegs) return;

      setRouteLoading(true);
      const legs: RouteLegInfo[] = [];
      let sawOverseasTransit = false;

      try {
        for (const dIdx of dayIndices) {
          const dayMarkers = tracks[dIdx].markers;
          const color = DAY_COLORS[dIdx % DAY_COLORS.length];
          if (dayMarkers.length < 2) continue;

          // In Overview mode, batch all waypoints per day in 1 Mapbox request for speed
          if (isOverview && travelProfile !== "transit" && dayMarkers.length <= 25) {
            if (cancelled || controller.signal.aborted) return;
            const coordsStr = dayMarkers.map((m) => `${m.lng},${m.lat}`).join(";");
            try {
              const resp = await fetch(
                `https://api.mapbox.com/directions/v5/mapbox/${travelProfile}/${coordsStr}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`,
                { signal: controller.signal }
              );
              const data = await resp.json();
              const route = data?.routes?.[0];
              if (cancelled || controller.signal.aborted) return;
              if (route?.geometry) {
                drawRouteLayer(`shared-route-day-${dIdx}`, route.geometry, color, false);
                legs.push({
                  fromIndex: dIdx,
                  toIndex: dIdx,
                  distanceMeters: route.distance || 0,
                  durationSeconds: route.duration || 0,
                });
              }
            } catch {}
            continue;
          }

          for (let i = 0; i < dayMarkers.length - 1; i++) {
            if (cancelled || controller.signal.aborted) return;
            const from = dayMarkers[i];
            const to = dayMarkers[i + 1];
            let geometry: any = null;
            let dist = 0;
            let dur = 0;
            let summary: string | undefined;
            let transitSteps: RouteLegInfo["transitSteps"];
            let overseasFallback = false;

            if (travelProfile === "transit") {
              try {
                const resp = await fetch(`${API_BASE_URL}/api/route/transit`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    origin: { lng: from.lng, lat: from.lat },
                    destination: { lng: to.lng, lat: to.lat },
                  }),
                  signal: controller.signal,
                });
                const data = await resp.json();
                if (data?.success && data?.data?.coordinates?.length >= 2) {
                  geometry = { type: "LineString", coordinates: data.data.coordinates };
                  dist = data.data.distance || 0;
                  dur = data.data.duration || 0;
                  summary = data.data.summary;
                  transitSteps = data.data.steps;
                } else if (data?.overseas) {
                  sawOverseasTransit = true;
                  overseasFallback = true;
                }
              } catch {
                // Fall back to Mapbox driving below
              }
            }

            if (!geometry) {
              const mbProfile = travelProfile === "transit" ? "driving" : travelProfile;
              try {
                const resp = await fetch(
                  `https://api.mapbox.com/directions/v5/mapbox/${mbProfile}/${from.lng},${from.lat};${to.lng},${to.lat}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`,
                  { signal: controller.signal }
                );
                const data = await resp.json();
                if (data?.routes?.[0]) {
                  geometry = data.routes[0].geometry;
                  dist = data.routes[0].distance || 0;
                  dur = data.routes[0].duration || 0;
                }
              } catch {}
            }

            if (cancelled || controller.signal.aborted) return;
            drawRouteLayer(`shared-route-seg-${dIdx}-${i}`, geometry, color, overseasFallback);

            legs.push({
              fromIndex: i,
              toIndex: i + 1,
              distanceMeters: dist,
              durationSeconds: dur,
              summary,
              transitSteps,
              overseasFallback,
            });
          }
        }
      } finally {
        if (!cancelled) {
          setRouteLegs(legs);
          setOverseasTransitNote(sawOverseasTransit);
          setRouteLoading(false);
        }
      }
    };

    renderDayOnMap();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    mapInstance,
    mapLoaded,
    styleVersion,
    tracks,
    selectedDay,
    isOverview,
    travelProfile,
    clearMapOverlay,
    fitMapToDay,
  ]);

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  if (loading) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <Loader2 className="w-10 h-10 text-purple-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-600">{t.loadingSharedPlan}</p>
        </div>
      </div>
    );
  }

  if (error || !packet) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-50 p-6">
        <div className="text-center max-w-sm bg-white rounded-2xl p-8 shadow-sm border border-gray-100">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3 text-xl">
            !
          </div>
          <h2 className="text-base font-semibold text-gray-900 mb-1">
            {language === "zh" ? "找不到该分享行程" : "Shared plan not found"}
          </h2>
          <p className="text-sm text-gray-500 mb-5">{error || t.sharedPlanNotFound}</p>
          <Button
            variant="outline"
            className="rounded-xl border-purple-200 text-purple-600 hover:bg-purple-50"
            onClick={() => router.push("/travelPlans")}
          >
            {language === "zh" ? "去看精选路线" : "Explore Routes"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Header */}
      <header className="flex-shrink-0 bg-white border-b border-gray-200/80 px-3 sm:px-4 py-2.5 z-20">
        <div className="flex items-center gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-xl flex-shrink-0 text-gray-600 hover:bg-gray-100"
            onClick={() => router.back()}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-gray-900 truncate" title={packet.name}>
                {packet.name}
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-purple-700 bg-purple-50 border border-purple-100 rounded-full px-2 py-0.5 flex-shrink-0">
                <Share2 className="h-3 w-3" />
                {t.sharedBadge}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-[11px] sm:text-xs text-gray-500 mt-0.5">
              <span className="inline-flex items-center gap-1 truncate">
                <User className="h-3 w-3 flex-shrink-0" />
                {packet.author?.name || "Travel Planner"}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(packet.createdAt)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3 w-3" />
                {packet.shareViews}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyShareLink}
              className="h-9 px-2.5 rounded-xl text-gray-600 hover:text-purple-700 hover:border-purple-200"
              title={language === "zh" ? "复制分享链接" : "Copy link"}
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              <span className="hidden md:inline ml-1.5 text-xs">
                {copiedLink
                  ? language === "zh"
                    ? "已复制"
                    : "Copied"
                  : language === "zh"
                  ? "复制链接"
                  : "Copy"}
              </span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                downloadItineraryMarkdown(packet.name, packet.description || "", tracks, language);
                toast.success(language === "zh" ? "已导出 Markdown 行程单" : "Exported (.md)");
              }}
              className="h-9 px-2.5 rounded-xl text-gray-600 hover:text-purple-700 hover:border-purple-200"
              title={language === "zh" ? "导出行程单" : "Export"}
            >
              <Download className="h-4 w-4" />
              <span className="hidden md:inline ml-1.5 text-xs">
                {language === "zh" ? "导出" : "Export"}
              </span>
            </Button>

            <Button
              size="sm"
              onClick={() => setShowImportDialog(true)}
              disabled={importLoading}
              className={cn(
                "h-9 px-3 rounded-xl font-medium shadow-sm text-white border-0",
                !isAuthenticated
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-gradient-to-r from-purple-600 to-pink-500 hover:from-purple-700 hover:to-pink-600"
              )}
            >
              <BookmarkPlus className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline text-xs">
                {importLoading ? t.adding : !isAuthenticated ? t.loginToSave : t.addToMyPlans}
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Responsive Split Layout: Mobile top-bottom, Desktop left-right */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Left (Desktop) / Upper (Mobile) Itinerary Panel */}
        <aside
          className={cn(
            "bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col min-h-0 transition-all duration-300 z-10",
            "md:w-[400px] lg:w-[430px] md:h-full md:flex-shrink-0",
            mobilePanelCollapsed ? "h-auto flex-shrink-0" : "h-[52%] md:h-full"
          )}
        >
          {/* Mobile Collapse/Expand Header Bar */}
          <button
            type="button"
            onClick={() => setMobilePanelCollapsed((v) => !v)}
            className="md:hidden flex items-center justify-between px-4 py-2 bg-gray-50/90 border-b border-gray-100 text-xs font-medium text-gray-700 flex-shrink-0"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Route className="w-3.5 h-3.5 text-purple-600 flex-shrink-0" />
              <span className="truncate">
                {activeSpot
                  ? activeSpot.title
                  : isOverview
                  ? `${language === "zh" ? "行程总览" : "Overview"} · ${tracks.length}${
                      language === "zh" ? "天" : "d"
                    } ${totalStopsCount} ${t.stopsLabel}`
                  : `${currentTrack?.dayText || ""} · ${currentMarkers.length} ${t.stopsLabel}`}
              </span>
            </span>
            <span className="flex items-center gap-1 text-purple-600 flex-shrink-0 ml-2">
              {mobilePanelCollapsed
                ? language === "zh"
                  ? "展开行程"
                  : "Expand"
                : language === "zh"
                ? "收起看地图"
                : "Collapse"}
              {mobilePanelCollapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </span>
          </button>

          {/* Panel Body */}
          {(!mobilePanelCollapsed || typeof window === "undefined") && (
            <div className={cn("flex-1 min-h-0 flex flex-col", mobilePanelCollapsed && "hidden md:flex")}>
              {/* Mobile SpotDetailCard page-switch view */}
              {activeSpot ? (
                <div className="md:hidden flex-1 min-h-0 overflow-y-auto">
                  <SpotDetailCard
                    spot={activeSpot}
                    mapInstance={mapInstance}
                    variant="sheet"
                    onClose={() => setActiveSpot(null)}
                    onNavigate={(s) => openNavChooser(s)}
                  />
                </div>
              ) : null}

              {/* Route List (always visible on Desktop; visible on Mobile when no spot selected) */}
              <div
                className={cn(
                  "flex-1 min-h-0 overflow-y-auto",
                  activeSpot ? "hidden md:block" : "block"
                )}
              >
                {/* Sticky Day Tabs (Overview + Each Day) */}
                {tracks.length > 0 && (
                  <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-gray-100 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {tracks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDay(-1);
                            setActiveSpot(null);
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0",
                            isOverview
                              ? "bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                          )}
                        >
                          <span>{language === "zh" ? "总览" : "All"}</span>
                          <span
                            className={cn(
                              "text-[10px] px-1.5 py-0.2 rounded-full",
                              isOverview ? "bg-white/25 text-white" : "bg-white text-gray-500"
                            )}
                          >
                            {totalStopsCount}
                          </span>
                        </button>
                      )}
                      {tracks.map((track, idx) => {
                        const active = idx === selectedDay;
                        const c = DAY_COLORS[idx % DAY_COLORS.length];
                        return (
                          <button
                            key={track.id || idx}
                            type="button"
                            onClick={() => {
                              setSelectedDay(idx);
                              setActiveSpot(null);
                            }}
                            style={active ? { backgroundColor: c } : undefined}
                            className={cn(
                              "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0",
                              active
                                ? "text-white shadow-sm"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                            )}
                          >
                            <span>{language === "zh" ? `第${idx + 1}天` : `Day ${idx + 1}`}</span>
                            <span
                              className={cn(
                                "text-[10px] px-1.5 py-0.2 rounded-full",
                                active ? "bg-white/25 text-white" : "bg-white text-gray-500"
                              )}
                            >
                              {track.markers.length}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Overview Summary & Transport Mode Bar */}
                {isOverview ? (
                  <div className="px-4 pt-3 pb-2.5 border-b border-gray-100 space-y-2.5">
                    <div>
                      <h2 className="text-sm font-bold text-gray-900">
                        {language === "zh"
                          ? `行程总览（共 ${tracks.length} 天 · ${totalStopsCount} 个地点）`
                          : `Trip Overview (${tracks.length} Days · ${totalStopsCount} Stops)`}
                      </h2>
                      {packet.description && (
                        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                          {packet.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex bg-gray-100 p-0.5 rounded-xl">
                        {(
                          [
                            { id: "driving", labelZh: "驾车", labelEn: "Drive", icon: "🚗" },
                            { id: "walking", labelZh: "步行", labelEn: "Walk", icon: "🚶" },
                            { id: "cycling", labelZh: "骑行", labelEn: "Bike", icon: "🚲" },
                            { id: "transit", labelZh: "公交", labelEn: "Transit", icon: "🚇" },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => setTravelProfile(mode.id)}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all",
                              travelProfile === mode.id
                                ? "bg-white text-purple-700 shadow-sm"
                                : "text-gray-600 hover:text-gray-900"
                            )}
                          >
                            {mode.icon} {language === "zh" ? mode.labelZh : mode.labelEn}
                          </button>
                        ))}
                      </div>

                      {routeLoading ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-purple-600">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {language === "zh" ? "算路中…" : "Routing…"}
                        </span>
                      ) : totalDistanceMeters > 0 ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-600">
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium">
                            {formatDistance(totalDistanceMeters, language)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                            {formatDuration(totalDurationSeconds, language)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* Day Summary & Transport Mode Bar */}
                {currentTrack && (
                  <div className="px-4 pt-3 pb-2 border-b border-gray-100 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-gray-900 leading-snug">
                          {currentTrack.dayText}
                        </h2>
                        {currentTrack.description && (
                          <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                            {currentTrack.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Transport Mode Pills + Total Stats */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex bg-gray-100 p-0.5 rounded-xl">
                        {(
                          [
                            { id: "driving", labelZh: "驾车", labelEn: "Drive", icon: "🚗" },
                            { id: "walking", labelZh: "步行", labelEn: "Walk", icon: "🚶" },
                            { id: "cycling", labelZh: "骑行", labelEn: "Bike", icon: "🚲" },
                            { id: "transit", labelZh: "公交", labelEn: "Transit", icon: "🚇" },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => setTravelProfile(mode.id)}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all",
                              travelProfile === mode.id
                                ? "bg-white text-purple-700 shadow-sm"
                                : "text-gray-600 hover:text-gray-900"
                            )}
                          >
                            {mode.icon} {language === "zh" ? mode.labelZh : mode.labelEn}
                          </button>
                        ))}
                      </div>

                      {routeLoading ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-purple-600">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {language === "zh" ? "算路中…" : "Routing…"}
                        </span>
                      ) : totalDistanceMeters > 0 ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-600">
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium">
                            {formatDistance(totalDistanceMeters, language)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                            {formatDuration(totalDurationSeconds, language)}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {overseasTransitNote && travelProfile === "transit" && (
                      <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                        {language === "zh"
                          ? "海外地区暂不支持实时公交画线，当前以虚线展示参考路网；点击地点导航可一键跳转 Google Maps 查看实时班次。"
                          : "Live overseas transit routing isn't available yet; dashed reference path shown. Tap Navigate to open Google Maps for live schedules."}
                      </div>
                    )}
                  </div>
                )}

                {/* Stops List (Overview grouped by day OR Single Day detailed list) */}
                {isOverview ? (
                  <div className="p-3 sm:p-4 space-y-4">
                    {tracks.map((track, dIdx) => {
                      const c = DAY_COLORS[dIdx % DAY_COLORS.length];
                      return (
                        <div
                          key={track.id || dIdx}
                          className="rounded-2xl border border-gray-100 bg-gray-50/40 overflow-hidden"
                        >
                          <div
                            onClick={() => {
                              setSelectedDay(dIdx);
                              setActiveSpot(null);
                            }}
                            className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white border-b border-gray-100 cursor-pointer hover:bg-purple-50/40 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: c }}
                              />
                              <span className="text-xs font-bold text-gray-900 truncate">
                                {track.dayText}
                              </span>
                            </div>
                            <span className="text-[11px] font-medium text-purple-600 flex-shrink-0">
                              {track.markers.length} {t.stopsLabel} →
                            </span>
                          </div>
                          {track.description && (
                            <p className="px-3.5 pt-2 text-[11px] text-gray-500 line-clamp-2">
                              {track.description}
                            </p>
                          )}
                          <div className="p-2.5 space-y-1.5">
                            {track.markers.map((marker, mIdx) => (
                              <div
                                key={marker.id || mIdx}
                                onClick={() => handleSelectSpot(marker, mIdx, true, dIdx)}
                                className={cn(
                                  "flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white border cursor-pointer transition-all",
                                  activeSpot?.dayIndex === dIdx && activeSpot?.trackIndex === mIdx
                                    ? "border-purple-400 ring-1 ring-purple-200"
                                    : "border-gray-100 hover:border-purple-200"
                                )}
                              >
                                <span
                                  className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0"
                                  style={{ backgroundColor: c }}
                                >
                                  {mIdx + 1}
                                </span>
                                <span className="text-xs font-medium text-gray-800 truncate flex-1">
                                  {marker.title}
                                </span>
                                <span className="text-[10px] text-gray-400 flex-shrink-0">
                                  {getMarkerLabel(marker.type, language)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                <div className="p-3 sm:p-4 space-y-2.5">
                  {currentMarkers.length === 0 ? (
                    <div className="text-center py-10 text-gray-400">
                      <MapPin className="w-10 h-10 mx-auto mb-2 opacity-40" />
                      <p className="text-xs">{t.noLocationsForDay}</p>
                    </div>
                  ) : (
                    currentMarkers.map((marker, idx) => {
                      const meta = parseMarkerDescription(marker.description);
                      const isSelected =
                        activeSpot?.dayIndex === selectedDay && activeSpot?.trackIndex === idx;
                      const leg = routeLegs.find((l) => l.fromIndex === idx);
                      const legExpanded = Boolean(expandedTransitLegs[idx]);

                      return (
                        <React.Fragment key={marker.id || idx}>
                          <div
                            onClick={() => handleSelectSpot(marker, idx, true)}
                            className={cn(
                              "group rounded-2xl border p-3 cursor-pointer transition-all bg-white",
                              isSelected
                                ? "border-purple-400 ring-2 ring-purple-100 shadow-sm"
                                : "border-gray-100 hover:border-purple-200 hover:shadow-sm"
                            )}
                          >
                            <div className="flex items-start gap-2.5">
                              <div
                                className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm"
                                style={{ backgroundColor: dayColor }}
                              >
                                {idx + 1}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="text-sm font-semibold text-gray-900 truncate">
                                    {marker.title}
                                  </h3>
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium flex-shrink-0">
                                    {getMarkerLabel(marker.type, language)}
                                  </span>
                                </div>

                                {meta.summary && (
                                  <p className="text-xs text-gray-600 mt-1 line-clamp-2 leading-relaxed">
                                    {meta.summary}
                                  </p>
                                )}

                                {(meta.ticket || meta.duration) && (
                                  <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-500">
                                    {meta.ticket && (
                                      <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md">
                                        <Ticket className="w-3 h-3" />
                                        {meta.ticket}
                                      </span>
                                    )}
                                    {meta.duration && (
                                      <span className="inline-flex items-center gap-1 bg-sky-50 text-sky-700 px-2 py-0.5 rounded-md">
                                        <Clock className="w-3 h-3" />
                                        {meta.duration}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openNavChooser({
                                    dayIndex: selectedDay,
                                    trackIndex: idx,
                                    title: marker.title,
                                    type: marker.type,
                                    description: marker.description,
                                    lng: marker.lng,
                                    lat: marker.lat,
                                    dayColor,
                                  });
                                }}
                                className="p-2 rounded-xl text-purple-600 bg-purple-50/70 hover:bg-purple-100 transition-colors flex-shrink-0"
                                title={language === "zh" ? "导航前往" : "Navigate"}
                              >
                                <Navigation className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Inter-stop travel leg connector */}
                          {leg && idx < currentMarkers.length - 1 && (
                            <div className="pl-5 py-0.5">
                              <div className="border-l-2 border-dashed border-gray-200 pl-3.5 py-1">
                                <div className="inline-flex items-center gap-2 text-[11px] text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-2.5 py-0.5">
                                  <span>
                                    {travelProfile === "walking"
                                      ? "🚶"
                                      : travelProfile === "cycling"
                                      ? "🚲"
                                      : travelProfile === "transit"
                                      ? "🚇"
                                      : "🚗"}
                                  </span>
                                  {leg.summary ? (
                                    <span className="font-medium text-purple-700">{leg.summary}</span>
                                  ) : null}
                                  {leg.durationSeconds > 0 && (
                                    <span>{formatDuration(leg.durationSeconds, language)}</span>
                                  )}
                                  {leg.distanceMeters > 0 && (
                                    <span>· {formatDistance(leg.distanceMeters, language)}</span>
                                  )}
                                  {leg.transitSteps && leg.transitSteps.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTransitLegs((prev) => ({
                                          ...prev,
                                          [idx]: !prev[idx],
                                        }))
                                      }
                                      className="text-purple-600 font-medium hover:underline ml-0.5"
                                    >
                                      {legExpanded
                                        ? language === "zh"
                                          ? "收起"
                                          : "Hide"
                                        : language === "zh"
                                        ? "换乘详情"
                                        : "Steps"}
                                    </button>
                                  )}
                                </div>

                                {legExpanded && leg.transitSteps && (
                                  <div className="mt-1.5 space-y-1 bg-purple-50/50 rounded-xl p-2 text-[11px] text-gray-600">
                                    {leg.transitSteps.map((s, si) => (
                                      <div key={si} className="flex items-start gap-1.5">
                                        <span>
                                          {s.type === "subway"
                                            ? "🚇"
                                            : s.type === "bus"
                                            ? "🚌"
                                            : s.type === "railway"
                                            ? "🚄"
                                            : "🚶"}
                                        </span>
                                        <span>
                                          {s.type === "walk"
                                            ? `${language === "zh" ? "步行" : "Walk"} ${Math.round(
                                                s.distance || 0
                                              )}m`
                                            : `${s.line || ""}（${s.from || ""} → ${s.to || ""}${
                                                s.stops ? ` · ${s.stops}站` : ""
                                              }）`}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Right (Desktop) / Lower (Mobile) Map Area */}
        <main className="flex-1 relative min-h-0">
          <MapboxMap
            className="w-full h-full"
            onAddOneMarker={() => {}}
            onLoadMap={() => setMapLoaded(true)}
            createMarkerDialogIsOpen={false}
            openCreateMarkerDialog={() => {}}
            readOnly={true}
            autoGeolocate={false}
          />

          {/* Desktop Floating SpotDetailCard anchored above marker */}
          {activeSpot && (
            <SpotDetailCard
              spot={activeSpot}
              mapInstance={mapInstance}
              variant="floating"
              hideOnMobile={true}
              onClose={() => setActiveSpot(null)}
              onNavigate={(s) => openNavChooser(s)}
            />
          )}

          {/* Built-in 3D In-App Navigator */}
          {activeNav && (
            <InAppNavigator
              mapInstance={mapInstance}
              destination={activeNav}
              initialMode={travelProfile}
              onClose={() => setActiveNav(null)}
            />
          )}

          {/* Fit Bounds Floating Button */}
          {!activeNav && visibleMarkers.length > 0 && (
            <button
              type="button"
              onClick={fitMapToDay}
              className="absolute bottom-8 left-3 z-10 bg-white/95 hover:bg-white text-gray-700 border border-gray-200/80 shadow-md rounded-full px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95"
            >
              <Crosshair className="w-3.5 h-3.5 text-purple-600" />
              {language === "zh" ? "居中" : "Fit"}
            </button>
          )}
        </main>
      </div>

      {/* Navigation Chooser Modal (3D In-App Nav + External Map Apps) */}
      {showNavChooser && navChooserSpot && (
        <div
          className="fixed inset-0 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-3 sm:p-4"
          onClick={() => setShowNavChooser(false)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5">
              <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-4 sm:hidden" />
              <div className="text-center mb-4">
                <h3 className="text-base font-bold text-gray-900">
                  {language === "zh" ? "选择导航方式" : "Choose Navigation"}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5 truncate">{navChooserSpot.title}</p>
              </div>

              {/* Primary: Built-in 3D Web Navigator */}
              <button
                type="button"
                onClick={() => startInAppNavigation(navChooserSpot)}
                className="w-full flex items-center gap-3.5 p-3.5 mb-3 rounded-2xl bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-md hover:from-purple-700 hover:to-pink-600 transition-all active:scale-[0.99]"
              >
                <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <Compass className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1 text-left">
                  <div className="font-semibold text-sm">
                    {language === "zh" ? "应用内 3D 实时导航" : "In-App 3D Navigation"}
                  </div>
                  <div className="text-[11px] text-white/85">
                    {language === "zh"
                      ? "无需跳转外部 App · 支持语音播报与罗盘跟随"
                      : "Stay in page · Voice guidance & live compass"}
                  </div>
                </div>
                <Navigation className="w-4 h-4 text-white/90" />
              </button>

              {/* Secondary: External Map Apps */}
              <div className="space-y-1.5 max-h-[40vh] overflow-y-auto">
                {availableMapApps.map((app, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      openInMapApp(app, {
                        lng: navChooserSpot.lng,
                        lat: navChooserSpot.lat,
                        title: navChooserSpot.title,
                      });
                      setShowNavChooser(false);
                    }}
                    className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors border border-gray-100"
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-lg"
                      style={{ backgroundColor: `${app.color}15` }}
                    >
                      {app.icon}
                    </div>
                    <div className="flex-1 text-left">
                      <div className="font-medium text-sm text-gray-900">{app.name}</div>
                      <div className="text-[11px] text-gray-500">
                        {t.openNavigationIn} {app.name}
                      </div>
                    </div>
                    <ExternalLink className="h-4 w-4 text-gray-400" />
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowNavChooser(false)}
                className="w-full mt-3 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 rounded-xl text-sm font-medium text-gray-700 transition-colors"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clone / Add to My Plans Dialog */}
      <Dialog open={showImportDialog} onOpenChange={setShowImportDialog}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookmarkPlus className="h-5 w-5 text-purple-600" />
              {!isAuthenticated ? t.loginRequired : t.addToMyPlans}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {importSuccess ? (
              <div className="text-center py-4">
                <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="w-7 h-7 text-emerald-600" />
                </div>
                <h3 className="text-base font-semibold text-gray-900 mb-1">{t.successAdded}</h3>
                <p className="text-xs text-gray-500">{t.addedToAccount}</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-gray-600">
                  {!isAuthenticated ? t.loginToSaveDesc : `${t.addToMyPlans} "${packet.name}"?`}
                </p>
                <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">{t.travelPlanLabel}</span>
                    <span className="font-semibold text-gray-900">{packet.name}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">{t.days}</span>
                    <span className="font-semibold text-gray-900">{tracks.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">{t.locations}</span>
                    <span className="font-semibold text-gray-900">
                      {tracks.reduce((sum, tr) => sum + tr.markers.length, 0)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
          {!importSuccess && (
            <DialogFooter className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setShowImportDialog(false)}
                disabled={importLoading}
                className="rounded-xl"
              >
                {!isAuthenticated ? t.maybeLater : t.cancel}
              </Button>
              {!isAuthenticated ? (
                <Link href="/login">
                  <Button className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white">
                    {t.loginToSave}
                  </Button>
                </Link>
              ) : (
                <Button
                  onClick={handleConfirmImport}
                  disabled={importLoading}
                  className="rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 hover:from-purple-700 hover:to-pink-600 text-white border-0"
                >
                  {importLoading ? t.adding : t.addToMyPlans}
                </Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SharedPacketPage;
