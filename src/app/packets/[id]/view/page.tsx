"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import type mapboxgl from "mapbox-gl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useMapStore } from "@/app/store/mapStore";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { downloadItineraryMarkdown } from "@/lib/exportItinerary";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useTranslation } from "@/lib/i18n";
import {
  LazyInAppNavigator as InAppNavigator,
  LazyMapboxMap as MapboxMap,
  getMapboxLib,
  preloadMap,
} from "@/components/mapbox/lazy";
import { fetchMapboxRoute, fetchTransitRoute, warmMapboxLegs } from "@/components/mapbox/directions";
import { ClampedText } from "@/components/ClampedText";
import { SpotDetailCard, type SpotDetailData } from "@/components/SpotDetailCard";
import { CreatorLink } from "@/components/CreatorLink";
import { PhotoCount } from "@/components/SpotPhotos";
import type { CreatorRef } from "@/lib/creators";
import { TravelModeIcon } from "@/components/TravelModeIcon";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import type { NavDestination } from "@/components/InAppNavigator";
import { requestCompassPermission } from "@/lib/compass";
import { DAY_COLORS } from "@/lib/dayColors";
import { plural } from "@/lib/plural";
import { canUseShareSheet, copyText, shareLink } from "@/lib/shareLink";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { getAvailableMapApps, openInMapApp, type MapApp } from "@/lib/mapUtils";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  MapPin,
  Navigation,
  ExternalLink,
  Share2,
  Download,
  Crosshair,
  Route,
  Clock,
  Ticket,
  Compass,
  Check,
  Copy,
  Eye,
  Pencil,
  Loader2,
  Trash2,
  Lock,
} from "lucide-react";

function safeGetStyle(map: mapboxgl.Map | null): ReturnType<mapboxgl.Map["getStyle"]> | null {
  if (!map) return null;
  try {
    return map.getStyle() || null;
  } catch {
    return null;
  }
}

type TravelProfile = "driving" | "walking" | "cycling" | "transit";

interface ViewMarker {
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
  markers: ViewMarker[];
}

interface PacketDetail {
  id: number;
  name: string;
  description?: string;
  shareCode?: string | null;
  shareType?: string;
  shareViews?: number;
  /** Set on saved copies: whose route this was */
  originalCreator?: CreatorRef | null;
  itineraryDays?: any[];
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

const ViewPacketPage = () => {
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const params = useParams();
  const router = useRouter();
  const packetId = params.id as string;
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  const mapInstance = useMapStore((state) => state.mapboxInstance);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);

  const [packet, setPacket] = useState<PacketDetail | null>(null);
  const [tracks, setTracks] = useState<DayTrack[]>([]);
  const [selectedDay, setSelectedDay] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);

  // Route & travel mode states
  const [travelProfile, setTravelProfile] = useState<TravelProfile>("driving");
  const [routeLegs, setRouteLegs] = useState<RouteLegInfo[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<number, boolean>>({});
  const [overseasTransitNote, setOverseasTransitNote] = useState(false);

  // SpotDetailCard, Navigation, Mobile panel
  const [activeSpot, setActiveSpot] = useState<SpotDetailData | null>(null);
  const [activeNav, setActiveNav] = useState<NavDestination | null>(null);
  const [mobilePanelCollapsed, setMobilePanelCollapsed] = useState(false);
  const [showNavChooser, setShowNavChooser] = useState(false);
  const [navChooserSpot, setNavChooserSpot] = useState<SpotDetailData | null>(null);
  const [availableMapApps, setAvailableMapApps] = useState<MapApp[]>([]);

  // Share dialogs
  const [showShareConfirmDialog, setShowShareConfirmDialog] = useState(false);
  const [showShareLinkDialog, setShowShareLinkDialog] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [shareLoading, setShareLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const routeAbortRef = useRef<AbortController | null>(null);

  const ensureToken = useCallback(async () => {
    let token = useAuthStore.getState().token;
    if (!token) {
      token = await getAccessTokenSilently({ cacheMode: "on" });
      useAuthStore.getState().setToken(token);
    }
    return token;
  }, [getAccessTokenSilently]);

  const fetchPacket = useCallback(async () => {
    if (!packetId) return;
    try {
      setLoading(true);
      setError(null);
      const response = await loadWithOfflineCopy(`packet:${packetId}`, async () => {
        await ensureToken();
        return (await http.get(`/api/packets/${packetId}`)) as any;
      });
      if (response?.data) {
        const packetData = response.data;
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
              .filter((m: ViewMarker) => !(m.lng === 0 && m.lat === 0)),
          }));
          setTracks(processedTracks);
          setSelectedDay(processedTracks.length > 1 ? -1 : 0);
        }
      } else {
        setError("notFound");
      }
    } catch (err) {
      console.error("Error fetching packet:", err);
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [packetId, ensureToken]);

  useEffect(() => {
    if (authLoading) return;
    // Without a connection the session may not load either; the saved copy still can
    if (isAuthenticated || !navigator.onLine) fetchPacket();
  }, [isAuthenticated, authLoading, fetchPacket]);

  useEffect(() => {
    setAvailableMapApps(getAvailableMapApps());
    preloadMap();
  }, []);

  useDocumentTitle(packet?.name);

  // Track Mapbox load & style.load reliably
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

  const totalDistanceMeters = useMemo(
    () => routeLegs.reduce((sum, l) => sum + (l.distanceMeters || 0), 0),
    [routeLegs]
  );
  const totalDurationSeconds = useMemo(
    () => routeLegs.reduce((sum, l) => sum + (l.durationSeconds || 0), 0),
    [routeLegs]
  );

  // Share handlers
  const handleShareClick = () => {
    if (!packet) return;
    if (packet.shareCode) {
      setShareUrl(`${window.location.origin}/shared/${packet.shareCode}`);
      setShowShareLinkDialog(true);
    } else {
      setShowShareConfirmDialog(true);
    }
  };

  const handleConfirmShare = async () => {
    if (!packet) return;
    try {
      setShareLoading(true);
      await ensureToken();
      const response = (await http.post(`/api/packets/${packetId}/share`, {
        shareType: "free",
      })) as any;
      if (response?.data?.shareCode) {
        const code = response.data.shareCode;
        setShareUrl(`${window.location.origin}/shared/${code}`);
        setPacket((prev) =>
          prev ? { ...prev, shareCode: code, shareType: "free", shareViews: prev.shareViews || 0 } : null
        );
        setShowShareConfirmDialog(false);
        setShowShareLinkDialog(true);
      }
    } catch {
      toast.error(language === "zh" ? "创建分享链接失败" : "Failed to create share link");
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    if (await copyText(shareUrl)) {
      setCopied(true);
      toast.success(language === "zh" ? "分享链接已复制！" : "Share link copied!");
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(language === "zh" ? "复制失败，请手动复制" : "Copy failed");
    }
  };

  const handleDisableShare = async () => {
    if (!packet?.shareCode) return;
    try {
      setShareLoading(true);
      await ensureToken();
      await http.delete(`/api/packets/${packetId}/share`);
      setPacket((prev) => (prev ? { ...prev, shareCode: null, shareType: "private" } : null));
      setShareUrl("");
      setShowShareLinkDialog(false);
      toast.success(language === "zh" ? "已停止分享" : "Sharing disabled");
    } catch {
      toast.error(language === "zh" ? "停止分享失败" : "Failed to disable sharing");
    } finally {
      setShareLoading(false);
    }
  };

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
    const lngs = visibleMarkers.map((m) => m.lng);
    const lats = visibleMarkers.map((m) => m.lat);
    const bounds: [number, number, number, number] = [
      Math.min(...lngs),
      Math.min(...lats),
      Math.max(...lngs),
      Math.max(...lats),
    ];
    mapInstance.fitBounds(bounds, {
      padding: { top: 64, bottom: 64, left: 48, right: 48 },
      maxZoom: 15,
      duration: 700,
    });
  }, [mapInstance, visibleMarkers]);

  const clearMapOverlay = useCallback(() => {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    const style = safeGetStyle(mapInstance);
    if (!mapInstance || !style) return;
    const layers = style.layers || [];
    const sources = style.sources || {};
    layers.forEach((layer: any) => {
      if (layer.id.startsWith("view-route-")) {
        try {
          mapInstance.removeLayer(layer.id);
        } catch {}
      }
    });
    Object.keys(sources).forEach((srcId) => {
      if (srcId.startsWith("view-route-")) {
        try {
          mapInstance.removeSource(srcId);
        } catch {}
      }
    });
  }, [mapInstance]);

  const handleSelectSpot = useCallback(
    (marker: ViewMarker, idx: number, shouldFly = true, explicitDayIdx?: number) => {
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

  // Render markers & draw routes when day, travelProfile, or style changes
  useEffect(() => {
    const mapboxLib = getMapboxLib();
    if (!mapInstance || !mapboxLib || !mapLoaded || tracks.length === 0) return;

    let cancelled = false;
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;

    const addPin = (marker: ViewMarker, dIdx: number, mIdx: number, color: string) => {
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

      const mbMarker = new mapboxLib.Marker({ element: el, anchor: "bottom" })
        .setLngLat([marker.lng, marker.lat])
        .addTo(mapInstance);
      markersRef.current.push(mbMarker);
    };

    const drawRouteLayer = (srcId: string, geometry: any, color: string, dashed: boolean) => {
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

    const render = async () => {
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

      dayIndices.forEach((dIdx) => {
        const color = DAY_COLORS[dIdx % DAY_COLORS.length];
        tracks[dIdx].markers.forEach((m, mIdx) => addPin(m, dIdx, mIdx, color));
      });

      fitMapToDay();

      const hasAnyLegs = dayIndices.some((dIdx) => tracks[dIdx].markers.length >= 2);
      if (!hasAnyLegs) return;

      setRouteLoading(true);
      const legs: RouteLegInfo[] = [];
      let sawOverseasTransit = false;

      try {
        // Start every lookup now; the loop below still draws them in order
        if (travelProfile !== "transit") {
          dayIndices.forEach((dIdx) => {
            const points = tracks[dIdx].markers.map((m): [number, number] => [m.lng, m.lat]);
            if (points.length < 2) return;
            if (isOverview && points.length <= 25) void fetchMapboxRoute(travelProfile, points);
            else warmMapboxLegs(travelProfile, points);
          });
        }

        for (const dIdx of dayIndices) {
          const dayMarkers = tracks[dIdx].markers;
          const color = DAY_COLORS[dIdx % DAY_COLORS.length];
          if (dayMarkers.length < 2) continue;

          if (isOverview && travelProfile !== "transit" && dayMarkers.length <= 25) {
            if (cancelled || controller.signal.aborted) return;
            const route = await fetchMapboxRoute(
              travelProfile,
              dayMarkers.map((m): [number, number] => [m.lng, m.lat])
            );
            if (cancelled || controller.signal.aborted) return;
            if (route?.geometry) {
              drawRouteLayer(`view-route-day-${dIdx}`, route.geometry, color, false);
              legs.push({
                fromIndex: dIdx,
                toIndex: dIdx,
                distanceMeters: route.distance,
                durationSeconds: route.duration,
              });
            }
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
              const data = await fetchTransitRoute([from.lng, from.lat], [to.lng, to.lat]);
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
              if (cancelled || controller.signal.aborted) return;
            }

            if (!geometry) {
              const mbProfile = travelProfile === "transit" ? "driving" : travelProfile;
              const route = await fetchMapboxRoute(mbProfile, [
                [from.lng, from.lat],
                [to.lng, to.lat],
              ]);
              if (route) {
                geometry = route.geometry;
                dist = route.distance;
                dur = route.duration;
              }
            }

            if (cancelled || controller.signal.aborted) return;
            drawRouteLayer(`view-route-seg-${dIdx}-${i}`, geometry, color, overseasFallback);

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

    render();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mapInstance, mapLoaded, styleVersion, tracks, selectedDay, isOverview, travelProfile, clearMapOverlay, fitMapToDay]);

  if (!authLoading && !isAuthenticated && !packet && !error) {
    return (
      <div className="w-full h-full flex items-center justify-center p-6">
        <div className="w-full max-w-md text-center p-8 bg-white rounded-3xl border border-brand-100">
          <Lock className="w-10 h-10 text-brand-600 mx-auto mb-5" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t.loginRequired}</h1>
          <p className="text-gray-600 mb-6">{t.loginRequiredMessage}</p>
          <Button
            onClick={() =>
              loginWithRedirect({
                appState: { returnTo: `/packets/${packetId}/view` },
                authorizationParams: { ui_locales: getAuth0UiLocale(language) },
              })
            }
            className="bg-brand-600 hover:bg-brand-700 text-white px-8 h-11 rounded-xl font-semibold"
          >
            {t.goToLogin}
          </Button>
        </div>
      </div>
    );
  }

  if (loading || authLoading) {
    return <TripDetailSkeleton label={language === "zh" ? "正在加载行程" : "Loading trip"} />;
  }

  if (error || !packet) {
    return (
      <LoadError
        kind={error || "notFound"}
        notFoundTitle={language === "zh" ? "找不到这个行程" : "Trip not found"}
        notFoundText={language === "zh" ? "它可能已被删除，或者属于另一个账号。" : "It may have been deleted, or it belongs to another account."}
        onRetry={fetchPacket}
      >
        <Button variant="outline" className="h-11 rounded-xl" onClick={() => router.push("/packets")}>
          {t.myTravelPlans}
        </Button>
      </LoadError>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Header */}
      <header data-nav-hide className="flex-shrink-0 bg-white border-b border-gray-200/80 px-3 sm:px-4 py-2.5 z-20">
        <div className="flex items-center gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="tap-area h-9 w-9 rounded-xl flex-shrink-0 text-gray-600 hover:bg-gray-100"
            onClick={() => router.push("/packets")}
            aria-label={language === "zh" ? "返回" : "Back"}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-base font-bold text-gray-900 truncate" title={packet.name}>
              {packet.name}
            </h1>
            <div className="flex items-center gap-2.5 text-[11px] sm:text-xs text-gray-500">
              <CreatorLink creator={packet.originalCreator} className="max-w-[50%] flex-shrink-0" />
              {packet.description && <p className="truncate">{packet.description}</p>}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <Link href={`/createTravelPlan?packetId=${packet.id}`}>
              <Button
                variant="outline"
                size="sm"
                aria-label={language === "zh" ? "编辑行程" : "Edit trip"}
                className="tap-area h-9 px-2.5 rounded-xl text-gray-700"
              >
                <Pencil className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline text-xs">{language === "zh" ? "编辑" : "Edit"}</span>
              </Button>
            </Link>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                downloadItineraryMarkdown(packet.name, packet.description || "", tracks, language);
                toast.success(language === "zh" ? "已导出 Markdown 行程单" : "Exported (.md)");
              }}
              className="tap-area h-9 px-2.5 rounded-xl text-gray-700"
              aria-label={language === "zh" ? "导出行程" : "Export itinerary"}
              >
              <Download className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden md:inline text-xs">{language === "zh" ? "导出" : "Export"}</span>
            </Button>

            <Button
              variant={packet.shareCode ? "outline" : "default"}
              size="sm"
              onClick={handleShareClick}
              disabled={shareLoading}
              className={cn(
                "tap-area h-9 px-3 rounded-xl font-medium",
                packet.shareCode
                  ? "border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
                  : "bg-brand-600 text-white border-0"
              )}
              aria-label={language === "zh" ? "分享行程" : "Share trip"}
              >
              <Share2 className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline text-xs">
                {packet.shareCode ? t.shared : t.shareAction}
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Responsive Split Layout (zero overlap with Mapbox controls!) */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        <aside
          data-nav-hide
          className={cn(
            "bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col min-h-0 transition-all duration-300 z-10",
            "md:w-[400px] lg:w-[430px] md:h-full md:flex-shrink-0",
            mobilePanelCollapsed ? "h-auto flex-shrink-0" : "h-[52%] md:h-full"
          )}
        >
          {/* Mobile Collapse/Expand Bar */}
          <button
            type="button"
            onClick={() => setMobilePanelCollapsed((v) => !v)}
            className={cn(
              "md:hidden h-11 items-center justify-between px-4 bg-gray-50/90 border-b border-gray-100 text-xs font-medium text-gray-700 flex-shrink-0",
              mobilePanelCollapsed || activeSpot ? "flex" : "hidden"
            )}
            aria-expanded={!mobilePanelCollapsed}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Route className="w-3.5 h-3.5 text-brand-600 flex-shrink-0" />
              <span className="truncate">
                {activeSpot
                  ? activeSpot.title
                  : isOverview
                  ? `${language === "zh" ? "行程总览" : "Overview"} · ${tracks.length}${
                      language === "zh" ? "天" : "d"
                    } ${language === "zh" ? `${totalStopsCount} ${t.stopsLabel}` : plural(totalStopsCount, "stop")}`
                  : `${currentTrack?.dayText || ""} · ${language === "zh" ? `${currentMarkers.length} ${t.stopsLabel}` : plural(currentMarkers.length, "stop")}`}
              </span>
            </span>
            <span className="flex items-center gap-1 text-brand-600 flex-shrink-0 ml-2">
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

          {(!mobilePanelCollapsed || typeof window === "undefined") && (
            <div className={cn("flex-1 min-h-0 flex flex-col", mobilePanelCollapsed && "hidden md:flex")}>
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

              <div className={cn("flex-1 min-h-0 overflow-y-auto", activeSpot ? "hidden md:block" : "block")}>
                {/* Sticky Overview + Day Tabs */}
                {tracks.length > 0 && (
                  <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-gray-100 pl-3 md:pr-3 py-1 md:py-2.5 flex items-center">
                    <div className="flex flex-1 min-w-0 max-md:h-11 items-center gap-1.5 overflow-x-auto scrollbar-hide">
                      {tracks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDay(-1);
                            setActiveSpot(null);
                          }}
                          className={cn(
                            "tap-area px-3 max-md:h-9 md:py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0",
                            isOverview
                              ? "bg-brand-600 text-white shadow-sm"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                          )}
                        >
                          <span>{language === "zh" ? "总览" : "All"}</span>
                          <span
                            className={cn(
                              "text-[10px] px-1.5 py-0.2 rounded-full",
                              isOverview ? "bg-black/20 text-white" : "bg-white text-gray-500"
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
                              "tap-area px-3 max-md:h-9 md:py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0",
                              active
                                ? "text-white shadow-sm"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                            )}
                          >
                            <span>{language === "zh" ? `第${idx + 1}天` : `Day ${idx + 1}`}</span>
                            <span
                              className={cn(
                                "text-[10px] px-1.5 py-0.2 rounded-full",
                                active ? "bg-black/20 text-white" : "bg-white text-gray-500"
                              )}
                            >
                              {track.markers.length}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobilePanelCollapsed(true)}
                      aria-label={language === "zh" ? "收起行程，全屏看地图" : "Collapse itinerary to see the map"}
                      className="md:hidden flex-shrink-0 w-11 h-11 flex items-center justify-center text-brand-600"
                    >
                      <ChevronUp className="w-5 h-5" />
                    </button>
                  </div>
                )}

                {/* Summary + Transport Mode Bar */}
                <div className="px-4 pt-3 pb-2.5 border-b border-gray-100 space-y-2.5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-bold text-gray-900 leading-snug min-w-0">
                        {isOverview
                          ? language === "zh"
                            ? `共 ${tracks.length} 天 · ${totalStopsCount} 个地点`
                            : `${plural(tracks.length, "day")} · ${plural(totalStopsCount, "stop")}`
                          : currentTrack?.dayText}
                      </h2>
                      {routeLoading ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-brand-600 flex-shrink-0">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {language === "zh" ? "算路中…" : "Routing…"}
                        </span>
                      ) : totalDistanceMeters > 0 ? (
                        <div className="flex items-center gap-1 text-[11px] flex-shrink-0">
                          <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-medium">
                            {formatDistance(totalDistanceMeters, language)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                            {formatDuration(totalDurationSeconds, language)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                    {!isOverview && currentTrack?.description && (
                      <ClampedText
                        text={currentTrack.description}
                        className="text-xs text-gray-500 mt-1 leading-relaxed"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex w-full md:w-auto md:inline-flex bg-gray-100 p-0.5 rounded-xl">
                      {(
                        [
                          { id: "driving", labelZh: "驾车", labelEn: "Drive" },
                          { id: "walking", labelZh: "步行", labelEn: "Walk" },
                          { id: "cycling", labelZh: "骑行", labelEn: "Bike" },
                          { id: "transit", labelZh: "公交", labelEn: "Transit" },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setTravelProfile(mode.id)}
                            aria-pressed={travelProfile === mode.id}
                          className={cn(
                            "flex-1 md:flex-none inline-flex items-center justify-center gap-1 px-2.5 h-10 md:h-auto md:py-1.5 rounded-lg text-xs font-medium transition-colors",
                            travelProfile === mode.id
                              ? "bg-white text-brand-700 shadow-sm"
                              : "text-gray-600 hover:text-gray-900"
                          )}
                        >
                          <TravelModeIcon mode={mode.id} />
                            {language === "zh" ? mode.labelZh : mode.labelEn}
                        </button>
                      ))}
                    </div>

                  </div>

                  {overseasTransitNote && travelProfile === "transit" && (
                    <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                      {language === "zh"
                        ? "海外地区暂不支持实时公交画线，当前以虚线展示参考路网；点击导航可一键跳转 Google Maps 查看实时班次。"
                        : "Live overseas transit routing isn't available yet; dashed reference path shown."}
                    </div>
                  )}
                </div>

                {/* Stops List: Overview vs Single Day */}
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
                            className="flex items-center justify-between gap-2 px-3.5 py-2.5 max-md:min-h-11 bg-white border-b border-gray-100 cursor-pointer hover:bg-brand-50/40 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: c }}
                              />
                              <button type="button" className="text-xs font-bold text-gray-900 text-left truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {track.dayText}
                              </button>
                            </div>
                            <span className="text-[11px] font-medium text-brand-600 flex-shrink-0">
                              {language === "zh" ? `${track.markers.length} ${t.stopsLabel}` : plural(track.markers.length, "stop")}
                            </span>
                          </div>
                          <div className="p-2.5 space-y-1.5">
                            {track.markers.map((marker, mIdx) => (
                              <div
                                key={marker.id || mIdx}
                                onClick={() => handleSelectSpot(marker, mIdx, true, dIdx)}
                                className={cn(
                                  "flex items-center gap-2.5 px-2.5 py-2 max-md:min-h-11 rounded-xl bg-white border cursor-pointer transition-all",
                                  activeSpot?.dayIndex === dIdx && activeSpot?.trackIndex === mIdx
                                    ? "border-brand-400 ring-1 ring-brand-200"
                                    : "border-gray-100 hover:border-brand-200"
                                )}
                              >
                                <span
                                  className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0"
                                  style={{ backgroundColor: c }}
                                >
                                  {mIdx + 1}
                                </span>
                                <button type="button" className="text-xs font-medium text-gray-800 flex-1 text-left truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                  {marker.title}
                                </button>
                                <PhotoCount count={parseMarkerDescription(marker.description).images?.length} />
                                <span className="text-[10px] text-gray-500 flex-shrink-0">
                                  {getMarkerLabel(marker.type, language)}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openNavChooser({
                                      dayIndex: dIdx,
                                      trackIndex: mIdx,
                                      title: marker.title,
                                      type: marker.type,
                                      description: marker.description,
                                      lng: marker.lng,
                                      lat: marker.lat,
                                      dayColor: c,
                                    });
                                  }}
                                  className="tap-area p-1.5 rounded-lg text-brand-600 bg-brand-50/70 hover:bg-brand-100 transition-colors flex-shrink-0"
                                  title={language === "zh" ? "导航前往" : "Navigate"}
                                  aria-label={language === "zh" ? `导航前往${marker.title}` : `Navigate to ${marker.title}`}
                                >
                                  <Navigation className="w-3 h-3" />
                                </button>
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
                      <div className="text-center py-10 text-gray-500">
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
                                  ? "border-brand-400 ring-2 ring-brand-100 shadow-sm"
                                  : "border-gray-100 hover:border-brand-200 hover:shadow-sm"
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
                                      <button type="button" className="max-w-full text-left truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{marker.title}</button>
                                    </h3>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-medium flex-shrink-0">
                                      {getMarkerLabel(marker.type, language)}
                                    </span>
                                  </div>
                                  {meta.summary && (
                                    <p className="text-xs text-gray-600 mt-1 line-clamp-2 leading-relaxed">
                                      {meta.summary}
                                    </p>
                                  )}
                                  <PhotoCount count={meta.images?.length} className="mt-1.5" />
                                  {(meta.ticket || meta.duration) && (
                                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]">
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
                                  className="tap-area p-2.5 md:p-2 rounded-xl text-brand-600 bg-brand-50/70 hover:bg-brand-100 transition-colors flex-shrink-0"
                                  aria-label={language === "zh" ? "导航前往" : "Navigate"}
                                >
                                  <Navigation className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {leg && idx < currentMarkers.length - 1 && (
                              <div className="pl-5 py-0.5">
                                <div className="border-l-2 border-dashed border-gray-200 pl-3.5 py-1">
                                  <div className="inline-flex items-center gap-2 text-[11px] text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-2.5 py-0.5">
                                    <TravelModeIcon mode={travelProfile} />
                                    {leg.summary && (
                                      <span className="font-medium text-brand-700">{leg.summary}</span>
                                    )}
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
                                        className="tap-area text-brand-600 font-medium hover:underline ml-0.5"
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
                                    <div className="mt-1.5 space-y-1 bg-brand-50/50 rounded-xl p-2 text-[11px] text-gray-600">
                                      {leg.transitSteps.map((s, si) => (
                                        <div key={si} className="flex items-start gap-1.5">
                                          <TravelModeIcon mode={s.type} className="mt-0.5 text-brand-600" />
                                          <span>
                                            {s.type === "walk"
                                              ? `${language === "zh" ? "步行" : "Walk"} ${Math.round(
                                                  s.distance || 0
                                                )}m`
                                              : `${s.line || ""}（${s.from || ""} → ${s.to || ""}${
                                                  s.stops ? ` · ${language === "zh" ? `${s.stops}站` : plural(s.stops, "stop")}` : ""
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

        {/* Right Map Area (clean, unobstructed!) */}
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

          {activeNav && (
            <InAppNavigator
              mapInstance={mapInstance}
              destination={activeNav}
              initialMode={travelProfile}
              onClose={() => setActiveNav(null)}
            />
          )}

          {!activeNav && visibleMarkers.length > 0 && (
            <button
              type="button"
              onClick={fitMapToDay}
              className="absolute bottom-[4.5rem] left-3 z-10 bg-white/95 hover:bg-white text-gray-700 border border-gray-200/80 shadow-md rounded-full px-3.5 h-11 md:h-8 text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95"
            >
              <Crosshair className="w-3.5 h-3.5 text-brand-600" />
              {language === "zh" ? "居中" : "Fit"}
            </button>
          )}
        </main>
      </div>

      {/* Navigation Chooser Modal */}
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

              <button
                type="button"
                onClick={() => startInAppNavigation(navChooserSpot)}
                className="w-full flex items-center gap-3.5 p-3.5 mb-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white shadow-md transition-all"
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

              <div className="space-y-1.5 max-h-[40vh] supports-[height:1dvh]:max-h-[40dvh] overflow-y-auto">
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
                    <ExternalLink className="h-4 w-4 text-gray-500" />
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowNavChooser(false)}
                className="w-full mt-3 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 rounded-xl text-sm font-medium text-gray-700"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Confirm Dialog */}
      <Dialog open={showShareConfirmDialog} onOpenChange={setShowShareConfirmDialog}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="h-5 w-5 text-brand-600" />
              {t.shareTravelPlan}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">{t.shareDialogDesc}</p>
          <DialogFooter className="flex gap-2">
            <Button variant="outline" onClick={() => setShowShareConfirmDialog(false)} disabled={shareLoading}>
              {t.cancel}
            </Button>
            <Button
              onClick={handleConfirmShare}
              disabled={shareLoading}
              className="bg-brand-600 text-white border-0"
            >
              {shareLoading ? t.creating : t.createShareLink}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share Link Dialog */}
      <Dialog open={showShareLinkDialog} onOpenChange={setShowShareLinkDialog}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="h-5 w-5 text-brand-600" />
              {t.shareLinkCreated}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="view-share-link">{t.shareLink}</Label>
              <div className="flex gap-2">
                <Input id="view-share-link" value={shareUrl} readOnly className="flex-1 text-xs font-mono" />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCopyShareUrl}
                  aria-label={language === "zh" ? "复制链接" : "Copy link"}
                  className="h-10 bg-brand-600 text-white"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              {canUseShareSheet() && (
                <Button
                  type="button"
                  onClick={() => shareLink({ title: packet.name, url: shareUrl })}
                  className="w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white"
                >
                  <Share2 className="w-4 h-4 mr-1.5" />
                  {language === "zh" ? "发送给朋友" : "Send to a friend"}
                </Button>
              )}
            </div>
            {packet.shareViews !== undefined && packet.shareViews > 0 && (
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Eye className="w-4 h-4 text-brand-500" />
                <span>
                  {packet.shareViews} {t.views}
                </span>
              </div>
            )}
          </div>
          <DialogFooter className="flex justify-between gap-2">
            <Button
              variant="outline"
              onClick={handleDisableShare}
              disabled={shareLoading}
              className="text-red-600 border-red-200 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              {shareLoading ? t.stopping : t.stopSharing}
            </Button>
            <Button onClick={() => setShowShareLinkDialog(false)}>{t.close}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ViewPacketPage;
