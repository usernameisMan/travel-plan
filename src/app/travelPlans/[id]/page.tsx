"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import type mapboxgl from "mapbox-gl";
import {
  LazyInAppNavigator as InAppNavigator,
  LazyMapboxMap as MapboxMap,
  getMapboxLib,
  preloadMap,
} from "@/components/mapbox/lazy";
import { fetchMapboxRoute, fetchTransitRoute, warmMapboxLegs } from "@/components/mapbox/directions";
import { useMapStore } from "@/app/store/mapStore";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { formatPassEnd, getPassLabel, isPassActive, type PassType } from "@/lib/access";
import type { CreatorRef } from "@/lib/creators";
import { getRedeemErrorMessage, redeemCode } from "@/lib/redeem";
import { toast } from "@/components/ui/toaster";
import { ClampedText } from "@/components/ClampedText";
import { CreatorLink } from "@/components/CreatorLink";
import { SpotDetailCard, SpotDetailData } from "@/components/SpotDetailCard";
import { PhotoCount } from "@/components/SpotPhotos";
import { TravelModeIcon } from "@/components/TravelModeIcon";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import type { NavDestination } from "@/components/InAppNavigator";
import { requestCompassPermission } from "@/lib/compass";
import { DAY_COLORS } from "@/lib/dayColors";
import { plural } from "@/lib/plural";
import { shareLink } from "@/lib/shareLink";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { parseMarkerDescription, hasRichGuideMeta } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { getAvailableMapApps, openInMapApp, type MapApp } from "@/lib/mapUtils";
import { downloadItineraryMarkdown } from "@/lib/exportItinerary";
// Type only: a value import would bundle the editor's drag-and-drop panel into this page
import type { RouteLegStat } from "@/components/traveTracks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarTrigger,
} from "@/components/ui/menubar";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Heart,
  Eye,
  Lock,
  Unlock,
  BookmarkPlus,
  Download,
  Ticket,
  Clock,
  DoorOpen,
  CheckCircle2,
  Loader2,
  Navigation,
  Share2,
  Pencil,
  MoreHorizontal,
  Route,
  Crosshair,
  MapPin,
  ShieldCheck,
  Star,
  MessageSquare,
  KeyRound,
  Send,
} from "lucide-react";

interface GuideReview {
  id: number;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface CreatorPublicProfile {
  bio?: string;
  contactInfo?: string;
}

interface MarketMarker {
  id: string;
  title: string;
  description: string;
  type: string;
  lng: string | null;
  lat: string | null;
  sortOrder: number;
  locked: boolean;
}

interface MarketDay {
  id: string;
  name: string;
  dayNumber: string;
  description?: string;
  sortOrder: number;
  markers: MarketMarker[];
}

interface MarketGuideDetail {
  id: number;
  name: string;
  description: string;
  coverImgUrl?: string | null;
  isCodeGated: boolean;
  views: number;
  favoritesCount: number;
  redeemedCount: number;
  creatorContact?: string;
  creator?: CreatorRef | null;
  isFavorited: boolean;
  isOwner: boolean;
  unlocked: boolean;
  canClone: boolean;
  passType?: PassType | null;
  passExpired: boolean;
  expiredPassType?: PassType | null;
  accessExpiresAt?: string | null;
  totalStops: number;
  lockedStops: number;
  createdAt: string;
  itineraryDays: MarketDay[];
}

function formatDistance(meters: number, lang: string): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  const km = (meters / 1000).toFixed(1);
  return lang === "zh" ? `${km} 公里` : `${km} km`;
}

function formatDuration(seconds: number, lang: string): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return lang === "zh" ? `${mins} 分钟` : `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return lang === "zh"
    ? m > 0
      ? `${h} 小时 ${m} 分`
      : `${h} 小时`
    : m > 0
    ? `${h}h ${m}m`
    : `${h}h`;
}

function formatDayTabLabel(day: MarketDay, idx: number, lang: string): string {
  const raw = (day.name || "").trim();
  if (!raw || /^\d+$/.test(raw)) {
    return lang === "zh" ? `第${idx + 1}天` : `Day ${idx + 1}`;
  }
  return raw;
}

export default function RouteDetailPage() {
  const params = useParams();
  const router = useRouter();
  const guideId = params?.id as string;

  const { isAuthenticated, isLoading: authLoading, user, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const [guide, setGuide] = useState<MarketGuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [selectedSpot, setSelectedSpot] = useState<SpotDetailData | null>(null);
  const [cloning, setCloning] = useState(false);

  // Sidebar tab: itinerary vs reviews
  const [sidebarTab, setSidebarTab] = useState<"itinerary" | "reviews">("itinerary");
  const [reviews, setReviews] = useState<GuideReview[]>([]);
  const [avgRating, setAvgRating] = useState<number>(0);
  const [creatorProfile, setCreatorProfile] = useState<CreatorPublicProfile | null>(null);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Unlock-with-code dialog
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [redeemCodeInput, setRedeemCodeInput] = useState("");
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  // Owner preview toggle: lets the creator see what a visitor without a code sees
  const [previewAsVisitor, setPreviewAsVisitor] = useState(false);

  // Route drawing & transit state
  const [transportMode, setTransportMode] = useState<string>("driving");
  const [isRouting, setIsRouting] = useState(false);
  const [routeLegStats, setRouteLegStats] = useState<Record<string, RouteLegStat>>({});
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<string, boolean>>({});

  // Map App Navigation dialog & built-in In-App Navigator
  const [navTarget, setNavTarget] = useState<{ title: string; lng: number; lat: number } | null>(null);
  const [activeNavDest, setActiveNavDest] = useState<NavDestination | null>(null);
  const [isMobilePanelCollapsed, setIsMobilePanelCollapsed] = useState(false);
  // Phone only: slide the map down so the itinerary takes the whole screen
  const [isMobileMapHidden, setIsMobileMapHidden] = useState(false);

  const hideMobileMap = () => {
    setIsMobilePanelCollapsed(false);
    setIsMobileMapHidden(true);
  };

  // Resize Mapbox when collapsing/expanding mobile upper panel or map
  useEffect(() => {
    if (!mapInstance) return;
    const timer = setTimeout(() => {
      try {
        mapInstance.resize();
      } catch {
        // ignore
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [isMobilePanelCollapsed, isMobileMapHidden, mapInstance]);

  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const routeAbortRef = useRef<AbortController | null>(null);

  const ensureToken = useCallback(async () => {
    if (!isAuthenticated) return null;
    let token = useAuthStore.getState().token;
    if (!token) {
      try {
        token = await getAccessTokenSilently({ cacheMode: "on" });
        useAuthStore.getState().setToken(token);
      } catch {
        return null;
      }
    }
    return token;
  }, [isAuthenticated, getAccessTokenSilently]);

  const fetchGuide = useCallback(async () => {
    if (!guideId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await loadWithOfflineCopy(
        `route:${guideId}`,
        async () => {
          await ensureToken();
          return (await http.get(`/api/marketplace/${guideId}`, {
            requiresAuth: false,
            optionalAuth: true,
          })) as any;
        },
        (data) => data?.data?.accessExpiresAt
      );
      if (res?.data) {
        setGuide(res.data);
      } else {
        setError("notFound");
      }
    } catch (err) {
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [guideId, ensureToken]);

  const fetchExtras = useCallback(async () => {
    if (!guideId) return;
    try {
      const res = (await http.get(`/api/marketplace/${guideId}/extras`, {
        requiresAuth: false,
      })) as any;
      if (res?.data) {
        setReviews(res.data.reviews || []);
        setAvgRating(res.data.avgRating || 0);
        setCreatorProfile(res.data.creatorProfile || null);
      }
    } catch {
      // non-fatal
    }
  }, [guideId]);

  useEffect(() => {
    // Wait for the session: fetching as a visitor first would load everything twice
    if (authLoading) return;
    fetchGuide();
  }, [authLoading, fetchGuide]);

  useEffect(() => {
    fetchExtras();
  }, [fetchExtras]);

  useEffect(() => {
    preloadMap();
  }, []);

  useDocumentTitle(guide?.name);

  // Lock an open page when the pass runs out. Navigation in progress is not cut off.
  const passEnd = guide?.unlocked ? guide.accessExpiresAt : null;
  const isNavigating = Boolean(activeNavDest);
  useEffect(() => {
    if (!passEnd || isNavigating) return;
    let done = false;
    const check = () => {
      if (done || isPassActive(passEnd)) return;
      done = true;
      setSelectedSpot(null);
      fetchGuide();
    };
    // A single long timer would stop while the device sleeps
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [passEnd, isNavigating, fetchGuide]);

  // Effective unlocked state (supports creator's "Preview as Visitor" mode)
  const effectiveUnlocked = guide
    ? guide.isOwner && guide.isCodeGated && previewAsVisitor
      ? false
      : guide.unlocked
    : false;

  const clearMarkers = useCallback(() => {
    markersRef.current.forEach((m) => {
      try {
        m.remove();
      } catch {
        // ignore
      }
    });
    markersRef.current = [];
  }, []);

  const clearRouteLayers = useCallback(() => {
    if (!mapInstance) return;
    try {
      const layers = mapInstance.getStyle()?.layers || [];
      layers.forEach((layer: any) => {
        if (layer.id.startsWith("mp-route-")) {
          if (mapInstance.getLayer(layer.id)) mapInstance.removeLayer(layer.id);
        }
      });
      const sources = mapInstance.getStyle()?.sources || {};
      Object.keys(sources).forEach((sid) => {
        if (sid.startsWith("mp-route-")) {
          if (mapInstance.getSource(sid)) mapInstance.removeSource(sid);
        }
      });
    } catch {
      // style not ready
    }
  }, [mapInstance]);

  // Compute visible markers for the selected day (respecting previewAsVisitor)
  const getVisibleDayMarkers = useCallback((): MarketMarker[] => {
    if (!guide) return [];
    const day = guide.itineraryDays[selectedDay];
    if (!day) return [];
    if (effectiveUnlocked) return day.markers;
    // Strict zero-preview: ALL markers are locked until a code is redeemed
    return day.markers.map((m) => ({
      ...m,
      title: language === "zh" ? "凭码解锁后查看" : "Unlock with a code to view",
      description: "",
      locked: true,
      lng: null,
      lat: null,
    }));
  }, [guide, selectedDay, effectiveUnlocked, language]);

  const drawDayRoute = useCallback(
    async (visibleMarkers: MarketMarker[], mode: string) => {
      if (!mapInstance) return;
      const unlockedPts = visibleMarkers.filter((m) => !m.locked && m.lng && m.lat);
      // Stop the previous draw first, or its remaining legs would land on the new day
      routeAbortRef.current?.abort();
      clearRouteLayers();
      setRouteLegStats({});
      if (unlockedPts.length < 2) {
        setIsRouting(false);
        return;
      }

      const controller = new AbortController();
      routeAbortRef.current = controller;

      setIsRouting(true);
      const isTransit = mode === "transit";
      const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];
      const nextStats: Record<string, RouteLegStat> = {};

      // Start every lookup now; the loop below still draws them in order
      if (!isTransit) warmMapboxLegs(mode, unlockedPts.map((m) => [m.lng, m.lat]));

      try {
        for (let i = 0; i < unlockedPts.length - 1; i++) {
          if (controller.signal.aborted) return;
          const from = unlockedPts[i];
          const to = unlockedPts[i + 1];

          try {
            let geometry: any = null;

            if (isTransit) {
              const transitRes = await fetchTransitRoute([from.lng, from.lat], [to.lng, to.lat]);
              if (controller.signal.aborted) return;

              if (transitRes?.success && transitRes?.data?.geometry) {
                const td = transitRes.data;
                geometry = td.geometry;
                nextStats[`${selectedDay}-${i}`] = {
                  distance: td.distance || 0,
                  duration: td.duration || 0,
                  mode: "transit",
                  transitSummary: td.summary,
                  transitCost: td.cost,
                  transitWalkingDistance: td.walkingDistance,
                  transitSteps: td.steps || [],
                };
              } else {
                const route = await fetchMapboxRoute("walking", [
                  [from.lng, from.lat],
                  [to.lng, to.lat],
                ]);
                if (route) {
                  geometry = route.geometry;
                  nextStats[`${selectedDay}-${i}`] = {
                    distance: route.distance,
                    duration: route.duration,
                    mode: "walking",
                  };
                }
              }
            } else {
              const route = await fetchMapboxRoute(mode, [
                [from.lng, from.lat],
                [to.lng, to.lat],
              ]);
              if (controller.signal.aborted) return;
              if (route) {
                geometry = route.geometry;
                nextStats[`${selectedDay}-${i}`] = {
                  distance: route.distance,
                  duration: route.duration,
                  mode,
                };
              }
            }

            if (!geometry || controller.signal.aborted) continue;

            const srcId = `mp-route-seg-${selectedDay}-${i}`;
            if (mapInstance.getSource(srcId)) continue;

            mapInstance.addSource(srcId, {
              type: "geojson",
              data: { type: "Feature", properties: {}, geometry },
            });
            mapInstance.addLayer({
              id: `mp-route-casing-${selectedDay}-${i}`,
              type: "line",
              source: srcId,
              layout: { "line-join": "round", "line-cap": "round" },
              paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.65 },
            });
            mapInstance.addLayer({
              id: srcId,
              type: "line",
              source: srcId,
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": dayColor,
                "line-width": 4.5,
                "line-opacity": 0.92,
                ...(isTransit ? { "line-dasharray": [2, 1.2] } : {}),
              },
            });
            mapInstance.addLayer({
              id: `mp-route-arrows-${selectedDay}-${i}`,
              type: "symbol",
              source: srcId,
              layout: {
                "symbol-placement": "line",
                "text-field": "▶",
                "text-size": 11,
                "symbol-spacing": 120,
              },
              paint: {
                "text-color": "#ffffff",
                "text-halo-color": dayColor,
                "text-halo-width": 1.5,
              },
            });
          } catch (err: any) {
            if (err?.name === "AbortError") return;
          }
        }
        if (!controller.signal.aborted) {
          setRouteLegStats(nextStats);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsRouting(false);
        }
      }
    },
    [mapInstance, selectedDay, clearRouteLayers]
  );

  const renderDayOnMap = useCallback(() => {
    const mapboxLib = getMapboxLib();
    if (!mapInstance || !mapboxLib || !guide) return;
    clearMarkers();

    const visibleMarkers = getVisibleDayMarkers();
    const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];
    const bounds = new mapboxLib.LngLatBounds();
    let hasValid = false;

    visibleMarkers.forEach((m, idx) => {
      if (m.locked || !m.lng || !m.lat) return;
      const lng = parseFloat(m.lng);
      const lat = parseFloat(m.lat);
      if (Number.isNaN(lng) || Number.isNaN(lat)) return;

      hasValid = true;
      bounds.extend([lng, lat]);

      const meta = parseMarkerDescription(m.description);
      const hasGuide = hasRichGuideMeta(meta);

      const el = document.createElement("div");
      el.style.cursor = "pointer";

      const inner = document.createElement("div");
      inner.style.position = "relative";
      inner.style.display = "flex";
      inner.style.flexDirection = "column";
      inner.style.alignItems = "center";
      inner.style.transition = "transform 160ms ease";

      const iconWrap = document.createElement("div");
      iconWrap.style.position = "relative";
      iconWrap.style.width = "44px";
      iconWrap.style.height = "44px";

      const img = document.createElement("img");
      img.src = `/markers/resized/${m.type || "star"}.png`;
      img.alt = m.title;
      img.style.width = "100%";
      img.style.height = "100%";
      img.style.objectFit = "contain";
      iconWrap.appendChild(img);

      const badge = document.createElement("div");
      badge.innerText = String(idx + 1);
      badge.style.position = "absolute";
      badge.style.top = "-4px";
      badge.style.right = "-6px";
      badge.style.minWidth = "20px";
      badge.style.height = "20px";
      badge.style.borderRadius = "9999px";
      badge.style.background = dayColor;
      badge.style.color = "#fff";
      badge.style.fontSize = "11px";
      badge.style.fontWeight = "700";
      badge.style.display = "flex";
      badge.style.alignItems = "center";
      badge.style.justifyContent = "center";
      badge.style.border = "2px solid #fff";
      iconWrap.appendChild(badge);

      if (hasGuide) {
        const dot = document.createElement("div");
        dot.innerText = "📝";
        dot.style.position = "absolute";
        dot.style.bottom = "0";
        dot.style.left = "-4px";
        dot.style.fontSize = "11px";
        dot.style.background = "#fff";
        dot.style.borderRadius = "9999px";
        dot.style.padding = "1px";
        iconWrap.appendChild(dot);
      }

      inner.appendChild(iconWrap);

      const label = document.createElement("div");
      label.innerText = m.title;
      label.style.marginTop = "2px";
      label.style.background = "rgba(17,24,39,0.86)";
      label.style.color = "#fff";
      label.style.fontSize = "11px";
      label.style.fontWeight = "600";
      label.style.padding = "2px 7px";
      label.style.borderRadius = "9999px";
      label.style.maxWidth = "130px";
      label.style.overflow = "hidden";
      label.style.textOverflow = "ellipsis";
      label.style.whiteSpace = "nowrap";
      inner.appendChild(label);

      el.appendChild(inner);

      el.addEventListener("mouseenter", () => {
        el.style.zIndex = "50";
        inner.style.transform = "scale(1.12)";
      });
      el.addEventListener("mouseleave", () => {
        el.style.zIndex = "10";
        inner.style.transform = "scale(1)";
      });
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelectedSpot({
          dayIndex: selectedDay,
          trackIndex: idx,
          title: m.title,
          type: m.type,
          description: m.description,
          lng,
          lat,
          dayColor,
        });
        mapInstance.flyTo({ center: [lng, lat], zoom: Math.max(mapInstance.getZoom(), 14), duration: 700 });
      });

      const marker = new mapboxLib.Marker({ element: el, anchor: "bottom" })
        .setLngLat([lng, lat])
        .addTo(mapInstance);
      markersRef.current.push(marker);
    });

    if (hasValid && !bounds.isEmpty()) {
      mapInstance.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: 60, right: 60 },
        maxZoom: 14,
        duration: 900,
      });
    }

    // Automatically draw connecting route for the selected day
    drawDayRoute(visibleMarkers, transportMode);
  }, [mapInstance, guide, selectedDay, getVisibleDayMarkers, clearMarkers, drawDayRoute, transportMode]);

  useEffect(() => {
    renderDayOnMap();
  }, [renderDayOnMap]);

  useEffect(() => {
    return () => {
      clearMarkers();
      routeAbortRef.current?.abort();
    };
  }, [clearMarkers]);

  const handleFitView = () => {
    const mapboxLib = getMapboxLib();
    if (!mapInstance || !mapboxLib) return;
    const visibleMarkers = getVisibleDayMarkers().filter((m) => !m.locked && m.lng && m.lat);
    if (visibleMarkers.length === 0) return;
    if (visibleMarkers.length === 1) {
      mapInstance.flyTo({
        center: [parseFloat(visibleMarkers[0].lng!), parseFloat(visibleMarkers[0].lat!)],
        zoom: 14,
        duration: 800,
      });
      return;
    }
    const bounds = new mapboxLib.LngLatBounds();
    visibleMarkers.forEach((m) => bounds.extend([parseFloat(m.lng!), parseFloat(m.lat!)]));
    mapInstance.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 60, right: 60 },
      maxZoom: 14,
      duration: 800,
    });
  };

  const handleCopyShareUrl = async () => {
    const result = await shareLink({ title: guide?.name, url: window.location.href });
    if (result === "copied") {
      toast.success(language === "zh" ? "已复制攻略链接，快去分享吧！" : "Guide link copied!");
    } else if (result === "failed") {
      toast.error(language === "zh" ? "复制失败，请手动复制浏览器地址栏" : "Copy failed");
    }
  };

  const handleExport = () => {
    if (!guide) return;
    downloadItineraryMarkdown(guide.name, guide.description, guide.itineraryDays, language);
    toast.success(language === "zh" ? "已导出 Markdown 行程单" : "Exported (.md)");
  };

  const handleLogin = () =>
    loginWithRedirect({
      appState: { returnTo: `/travelPlans/${guideId}` },
      authorizationParams: { ui_locales: getAuth0UiLocale(language) },
    });

  const handleToggleFavorite = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    try {
      await ensureToken();
      const res = guide.isFavorited
        ? ((await http.delete(`/api/marketplace/${guide.id}/favorite`)) as any)
        : ((await http.post(`/api/marketplace/${guide.id}/favorite`)) as any);
      setGuide((prev) =>
        prev
          ? {
              ...prev,
              isFavorited: Boolean(res?.data?.isFavorited),
              favoritesCount: res?.data?.favoritesCount ?? prev.favoritesCount,
            }
          : null
      );
    } catch {
      toast.error(language === "zh" ? "收藏操作失败" : "Failed to update favorite");
    }
  };

  const handleUnlock = () => {
    if (!guide) return;
    if (guide.isOwner && previewAsVisitor) {
      setPreviewAsVisitor(false);
      toast.info(language === "zh" ? "已切回创作者完整视角" : "Returned to creator view");
      return;
    }
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    setRedeemError(null);
    setShowUnlockModal(true);
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guide || !redeemCodeInput.trim()) return;
    setRedeeming(true);
    setRedeemError(null);
    try {
      await ensureToken();
      const result = await redeemCode(redeemCodeInput, guide.id);
      toast.success(
        result.passType === "creator_month"
          ? language === "zh"
            ? "阅读订阅已生效，30 天内可查看该创作者的全部公开路线"
            : "Subscribed! All of this creator's public routes are open for 30 days"
          : language === "zh"
          ? "兑换成功，已解锁完整路线"
          : "Redeemed! Full route unlocked"
      );
      setRedeemCodeInput("");
      setShowUnlockModal(false);
      await fetchGuide();
    } catch (err) {
      console.error("Failed to redeem code:", err);
      setRedeemError(getRedeemErrorMessage(err, language === "zh"));
    } finally {
      setRedeeming(false);
    }
  };

  const handleShowReviews = () => {
    setSidebarTab("reviews");
    setIsMobilePanelCollapsed(false);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guide) return;
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    if (newComment.trim().length < 2) {
      toast.error(language === "zh" ? "请至少输入 2 个字的评价" : "Please enter at least 2 characters");
      return;
    }
    setSubmittingReview(true);
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/reviews`, {
        rating: newRating,
        comment: newComment.trim(),
        userName: user?.name || user?.nickname || "旅行者",
      });
      setNewComment("");
      setNewRating(5);
      toast.success(language === "zh" ? "评价发布成功！" : "Review posted!");
      await fetchExtras();
    } catch {
      toast.error(language === "zh" ? "发布评价失败" : "Failed to post review");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleClone = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    setCloning(true);
    try {
      await ensureToken();
      const res = (await http.post(`/api/marketplace/${guide.id}/clone`, {})) as any;
      toast.success(
        language === "zh"
          ? "已克隆到「我的旅行计划」，正在进入编辑…"
          : "Cloned to My Travel Plans!"
      );
      if (res?.data?.id) {
        router.push(`/createTravelPlan?packetId=${res.data.id}`);
      }
    } catch {
      toast.error(language === "zh" ? "保存副本失败，请确认已永久解锁该路线" : "Failed to clone guide");
    } finally {
      setCloning(false);
    }
  };

  // A refetch (after redeeming a code) keeps the page, so the map is not torn down and rebuilt
  if (loading && !guide) {
    return (
      <TripDetailSkeleton
        label={language === "zh" ? "正在加载路线" : "Loading route"}
        className="h-full"
      />
    );
  }

  if (error || !guide) {
    return (
      <LoadError
        kind={error || "notFound"}
        notFoundTitle={language === "zh" ? "找不到这条路线" : "Route not found"}
        notFoundText={language === "zh" ? "它可能已被作者删除，或改为私密。" : "The author may have deleted it or made it private."}
        onRetry={fetchGuide}
      >
        <Button asChild variant="outline" className="h-11 rounded-xl">
          <Link href="/travelPlans">{language === "zh" ? "返回精选路线" : "Back to Routes"}</Link>
        </Button>
      </LoadError>
    );
  }

  // Visitors without a code only see the gate, so the map is not created behind it
  const canLoadMap = !guide.isCodeGated || guide.unlocked;
  const currentDay = guide.itineraryDays[selectedDay];
  const visibleMarkers = getVisibleDayMarkers();
  const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];

  // Daily route totals
  let dayTotalDist = 0;
  let dayTotalDur = 0;
  let hasStats = false;
  for (let i = 0; i < Math.max(0, visibleMarkers.length - 1); i++) {
    const st = routeLegStats[`${selectedDay}-${i}`];
    if (st) {
      dayTotalDist += st.distance;
      dayTotalDur += st.duration;
      hasStats = true;
    }
  }

  // The server only accepts reviews of code-gated routes from people who redeemed a code
  const canReview =
    !guide.isCodeGated || (!guide.isOwner && (guide.unlocked || guide.passExpired));
  const creatorContact = guide.creatorContact || creatorProfile?.contactInfo;

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Bar */}
      <div
        data-nav-hide
        className="bg-white border-b border-gray-200 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 flex-shrink-0 z-10"
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <Link href="/travelPlans">
            <Button variant="ghost" size="icon" className="tap-area w-9 h-9 rounded-xl" aria-label={language === "zh" ? "返回精选路线" : "Back to routes"}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-gray-900 text-sm sm:text-base leading-snug line-clamp-2 sm:line-clamp-1">{guide.name}</h1>
              {guide.isCodeGated ? (
                <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-brand-700 text-white text-[11px] font-bold flex-shrink-0">
                  {language === "zh" ? "凭码解锁" : "Code-Gated"}
                </span>
              ) : (
                <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold flex-shrink-0">
                  {language === "zh" ? "免费" : "FREE"}
                </span>
              )}
              {guide.isOwner && (
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-[10px] font-semibold">
                  {language === "zh" ? "我的攻略" : "Owner"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 text-xs text-gray-500 whitespace-nowrap overflow-hidden">
              <span
                className={cn(
                  "sm:hidden font-bold flex-shrink-0",
                  guide.isCodeGated ? "text-brand-700" : "text-emerald-700"
                )}
              >
                {guide.isCodeGated
                  ? language === "zh"
                    ? "凭码解锁"
                    : "Code-Gated"
                  : language === "zh"
                  ? "免费"
                  : "FREE"}
              </span>
              <CreatorLink creator={guide.creator} className="max-w-[9rem] sm:max-w-[14rem]" />
              <span className="inline-flex items-center gap-1 flex-shrink-0">
                <Eye className="w-3 h-3" /> {guide.views}
              </span>
              <span className="inline-flex items-center gap-1 flex-shrink-0">
                <Heart className="w-3 h-3" /> {guide.favoritesCount}
              </span>
              {guide.isCodeGated && (
                <span className="hidden sm:inline-flex items-center gap-1 flex-shrink-0">
                  <KeyRound className="w-3 h-3" />
                  {language === "zh" ? `${guide.redeemedCount} 人兑换` : `${guide.redeemedCount} redeemed`}
                </span>
              )}
              <span className="truncate">
                {guide.itineraryDays.length}{language === "zh" ? "天" : "d"} · {language === "zh" ? `${guide.totalStops}站` : plural(guide.totalStops, "stop")}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Creator quick controls: Preview as Visitor + Edit */}
          {guide.isOwner && guide.isCodeGated && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPreviewAsVisitor((v) => !v)}
              className={cn(
                "h-9 px-2.5 rounded-xl text-xs hidden lg:flex items-center gap-1.5",
                previewAsVisitor
                  ? "border-amber-400 bg-amber-50 text-amber-800"
                  : "border-gray-200 text-gray-600"
              )}
            >
              <Lock className="w-3.5 h-3.5" />
              {previewAsVisitor
                ? language === "zh"
                  ? "退出访客视角"
                  : "Exit Preview"
                : language === "zh"
                ? "预览访客视角"
                : "Visitor Preview"}
            </Button>
          )}
          {guide.isOwner && (
            <Link href={`/createTravelPlan?packetId=${guide.id}`} className="hidden sm:block">
              <Button variant="outline" size="sm" className="h-9 px-2.5 rounded-xl text-xs flex items-center gap-1">
                <Pencil className="w-3.5 h-3.5" />
                {language === "zh" ? "编辑" : "Edit"}
              </Button>
            </Link>
          )}

          <Button
            variant="outline"
            size="icon"
            onClick={handleCopyShareUrl}
            className="tap-area w-9 h-9 rounded-xl text-gray-600"
            title={language === "zh" ? "分享路线" : "Share route"}
            aria-label={language === "zh" ? "分享路线" : "Share route"}
          >
            <Share2 className="w-4 h-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleToggleFavorite}
            aria-label={language === "zh" ? "收藏" : "Save"}
            aria-pressed={guide.isFavorited}
            className="tap-area h-9 px-2.5 rounded-xl"
          >
            <Heart
              className={cn(
                "w-4 h-4 sm:mr-1",
                guide.isFavorited ? "fill-pink-500 text-pink-500" : "text-gray-500"
              )}
            />
            <span className="hidden sm:inline text-xs">
              {guide.isFavorited
                ? language === "zh"
                  ? "已收藏"
                  : "Saved"
                : language === "zh"
                ? "收藏"
                : "Save"}
            </span>
          </Button>

          {effectiveUnlocked ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                aria-label={language === "zh" ? "导出行程单" : "Export itinerary"}
                className="hidden sm:inline-flex h-9 px-2.5 rounded-xl"
              >
                <Download className="w-4 h-4 sm:mr-1" />
                <span className="hidden md:inline text-xs">
                  {language === "zh" ? "导出" : "Export"}
                </span>
              </Button>
              {guide.canClone && (
              <Button
                size="sm"
                disabled={cloning}
                onClick={handleClone}
                className="hidden sm:inline-flex h-9 px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 shadow-sm"
              >
                {cloning ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <BookmarkPlus className="w-4 h-4 mr-1.5" />
                )}
                <span className="text-xs font-semibold">
                  {language === "zh" ? "克隆到我的行程" : "Clone"}
                </span>
              </Button>
              )}
              {/* Phones: one menu keeps the title readable */}
              <Menubar className="sm:hidden h-9 p-0 border-0 bg-transparent">
                <MenubarMenu>
                  <MenubarTrigger
                    aria-label={language === "zh" ? "更多操作" : "More actions"}
                    className="tap-area w-9 h-9 p-0 justify-center rounded-xl border border-input bg-background text-gray-600"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </MenubarTrigger>
                  <MenubarContent align="end" className="rounded-xl">
                    {guide.canClone && (
                      <MenubarItem disabled={cloning} onSelect={handleClone} className="h-11 gap-2.5">
                        <BookmarkPlus className="w-4 h-4 text-brand-600" />
                        {language === "zh" ? "克隆到我的行程" : "Clone to my trips"}
                      </MenubarItem>
                    )}
                    <MenubarItem onSelect={handleExport} className="h-11 gap-2.5">
                      <Download className="w-4 h-4 text-gray-500" />
                      {language === "zh" ? "导出行程单" : "Export itinerary"}
                    </MenubarItem>
                    {guide.isOwner && (
                      <MenubarItem
                        onSelect={() => router.push(`/createTravelPlan?packetId=${guide.id}`)}
                        className="h-11 gap-2.5"
                      >
                        <Pencil className="w-4 h-4 text-gray-500" />
                        {language === "zh" ? "编辑" : "Edit"}
                      </MenubarItem>
                    )}
                    {guide.isOwner && guide.isCodeGated && (
                      <MenubarItem onSelect={() => setPreviewAsVisitor(true)} className="h-11 gap-2.5">
                        <Lock className="w-4 h-4 text-gray-500" />
                        {language === "zh" ? "预览访客视角" : "Visitor preview"}
                      </MenubarItem>
                    )}
                  </MenubarContent>
                </MenubarMenu>
              </Menubar>
            </>
          ) : (
            <Button
              size="sm"
              onClick={handleUnlock}
              className="tap-area h-9 px-3 sm:px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0"
            >
              <KeyRound className="w-4 h-4 mr-1.5" />
              <span className="text-xs font-semibold">
                {guide.isOwner
                  ? language === "zh"
                    ? "退出访客视角"
                    : "Exit Preview"
                  : language === "zh"
                  ? "输入分享码"
                  : "Enter code"}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar (Desktop) / Upper Collapsible Info Panel (Mobile) */}
        <div
          data-nav-hide
          className={cn(
            "w-full md:w-[420px] md:h-full bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col min-h-0 overflow-hidden transition-[height] duration-250 ease-out",
            isMobilePanelCollapsed
              ? "h-[44px]"
              : isMobileMapHidden
              ? "h-[calc(100%-44px)]"
              : "h-[55%]"
          )}
        >
          {/* Phone bar while the list is closed or a stop is open; the list carries its own collapse button */}
          <button
            type="button"
            onClick={() => {
              setIsMobileMapHidden(false);
              setIsMobilePanelCollapsed((v) => !v);
            }}
            aria-expanded={!isMobilePanelCollapsed}
            className={cn(
              "md:hidden h-[44px] px-4 items-center justify-between bg-brand-50/70 hover:bg-brand-50 border-b border-brand-100 flex-shrink-0 text-xs font-semibold text-brand-700",
              isMobilePanelCollapsed || selectedSpot ? "flex" : "hidden"
            )}
          >
            <span className="truncate">
              {isMobilePanelCollapsed
                ? language === "zh"
                  ? `展开路线与攻略（${guide.itineraryDays.length}天 · ${guide.totalStops}站）`
                  : `Expand Itinerary (${plural(guide.totalStops, "stop")})`
                : language === "zh"
                ? "收起路线面板，全屏看地图"
                : "Collapse panel for full-screen map"}
            </span>
            <span className="ml-2 flex-shrink-0">
              {isMobilePanelCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </span>
          </button>

          {/* Mobile: when a spot is selected, switch the entire upper info panel into Spot Detail view with Back button */}
          {!isMobilePanelCollapsed && selectedSpot && (
            <div className="md:hidden flex-1 min-h-0">
              <SpotDetailCard
                variant="sheet"
                spot={selectedSpot}
                onClose={() => setSelectedSpot(null)}
                onNavigate={(spot) => setNavTarget({ title: spot.title, lng: spot.lng, lat: spot.lat })}
              />
            </div>
          )}

          <div
            className={cn(
              "flex-1 min-h-0 flex-col overflow-hidden",
              isMobilePanelCollapsed
                ? "hidden md:flex"
                : selectedSpot
                ? "hidden md:flex"
                : "flex"
            )}
          >
          {/* Sidebar Main Tabs: Itinerary vs Reviews (pinned at top) */}
          <div className="flex border-b border-gray-200 pl-3 md:pr-3 md:pt-1 bg-white flex-shrink-0">
            <button
              onClick={() => setSidebarTab("itinerary")}
              className={cn(
                "flex-1 max-md:h-11 py-2 text-xs font-semibold border-b-2 transition",
                sidebarTab === "itinerary"
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              )}
            >
              {language === "zh" ? "路线与攻略" : "Itinerary"}
            </button>
            <button
              onClick={() => setSidebarTab("reviews")}
              className={cn(
                "flex-1 max-md:h-11 py-2 text-xs font-semibold border-b-2 transition flex items-center justify-center gap-1.5",
                sidebarTab === "reviews"
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              )}
            >
              <MessageSquare className="hidden min-[360px]:block w-3.5 h-3.5 flex-shrink-0" />
              <span className="whitespace-nowrap">
                {language === "zh" ? "评价与作者" : "Reviews"} ({reviews.length})
              </span>
              {avgRating > 0 && (
                <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
                  <Star className="w-2.5 h-2.5 mr-0.5 fill-current" aria-hidden="true" />
                  {avgRating}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsMobileMapHidden(false);
                setIsMobilePanelCollapsed(true);
              }}
              aria-label={language === "zh" ? "收起路线面板，全屏看地图" : "Collapse panel to see the map"}
              className="md:hidden flex-shrink-0 w-11 h-11 flex items-center justify-center text-brand-600"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
          </div>

          {sidebarTab === "reviews" ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Creator Profile Card */}
              <div className="rounded-2xl bg-brand-50 border border-brand-100 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <CreatorLink creator={guide.creator} className="text-sm" />
                  {avgRating > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {avgRating} ({reviews.length})
                    </span>
                  )}
                </div>
                {creatorProfile?.bio && (
                  <p className="text-xs text-gray-600 leading-relaxed">{creatorProfile.bio}</p>
                )}
                {creatorContact && (
                  <p className="text-[11px] text-brand-700 font-medium">
                    {language === "zh" ? "联系作者：" : "Contact: "}
                    <span className="select-all break-all">{creatorContact}</span>
                  </p>
                )}
              </div>

              {/* Write a Review Form */}
              {!canReview ? (
                !guide.isOwner && (
                  <p className="rounded-2xl border border-gray-200 px-3 py-2.5 text-xs text-gray-500">
                    {language === "zh" ? "兑换该路线后即可发表评价。" : "Redeem a code for this route to leave a review."}
                  </p>
                )
              ) : (
              <form onSubmit={handleSubmitReview} className="rounded-2xl border border-gray-200 p-3 space-y-2.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700">
                    {language === "zh" ? "写下你的真实体验" : "Leave a review"}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        type="button"
                        key={star}
                        onClick={() => setNewRating(star)}
                        aria-label={language === "zh" ? `${star} 星` : plural(star, "star")}
                        aria-pressed={star === newRating}
                        className="p-2.5 -my-2 md:p-0.5 md:my-0"
                      >
                        <Star
                          className={cn(
                            "w-4 h-4 transition",
                            star <= newRating
                              ? "fill-amber-400 text-amber-400"
                              : "text-gray-300"
                          )}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  rows={2}
                  placeholder={
                    language === "zh"
                      ? "路线合理吗？门票和避坑信息实用吗？分享给其他旅行者…"
                      : "Share how helpful this guide was…"
                  }
                  className="text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingReview}
                  className="w-full h-11 md:h-8 rounded-xl text-xs bg-brand-600 text-white border-0"
                >
                  {submittingReview ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : (
                    <Send className="w-3.5 h-3.5 mr-1" />
                  )}
                  {language === "zh" ? "发布评价" : "Post Review"}
                </Button>
              </form>
              )}

              {/* Review List */}
              {reviews.length === 0 ? (
                <div className="text-center py-8 text-xs text-gray-500">
                  {language === "zh" ? "还没有评价" : "No reviews yet"}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-800">{rev.userName}</span>
                        <div className="flex items-center gap-0.5">
                          {Array.from({ length: rev.rating }).map((_, idx) => (
                            <Star key={idx} className="w-3 h-3 fill-amber-400 text-amber-400" />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">
                        {rev.comment}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {new Date(rev.createdAt).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* Guide Summary + Value Highlights (highlights stay off phones, where the first stop matters more) */}
          <div
            className={cn(
              "px-4 py-2.5 bg-brand-50/60 border-b border-brand-100 space-y-1.5",
              !guide.description && "hidden md:block"
            )}
          >
            {guide.description && (
              <ClampedText text={guide.description} className="text-xs text-gray-700 leading-relaxed" />
            )}
            <div className="hidden md:flex flex-wrap gap-1.5 text-[11px] text-brand-700">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-brand-100 font-medium">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                {language === "zh" ? "精准地图打点" : "Verified Map Pins"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-brand-100 font-medium">
                <TravelModeIcon mode="transit" className="w-3 h-3" />
                {language === "zh" ? "公交/地铁换乘" : "Transit Routes"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-brand-100 font-medium">
                <Compass className="w-3 h-3" aria-hidden="true" />
                {language === "zh" ? "站内实时导航" : "1-Tap Navigation"}
              </span>
            </div>
          </div>

          {/* Day Tabs + Transport Mode Selector (sticky inside scrollable pane) */}
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur px-3 py-1 pb-2 md:py-2 border-b border-gray-100 md:space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 max-md:h-11 items-center gap-1.5 overflow-x-auto scrollbar-hide">
                {guide.itineraryDays.map((d, idx) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setSelectedDay(idx);
                      setSelectedSpot(null);
                    }}
                    className={cn(
                      "tap-area px-3 max-md:h-9 md:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition",
                      selectedDay === idx
                        ? "bg-brand-600 text-white shadow-sm"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    )}
                  >
                    {formatDayTabLabel(d, idx, language)}
                  </button>
                ))}
              </div>

              <Select value={transportMode} onValueChange={setTransportMode}>
                <SelectTrigger className="tap-area w-[104px] md:w-[116px] h-9 md:h-8 rounded-xl text-xs flex-shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="driving">
                    <span className="inline-flex items-center gap-1.5">
                      <TravelModeIcon mode="driving" />
                      {language === "zh" ? "驾车" : "Driving"}
                    </span>
                  </SelectItem>
                  <SelectItem value="transit">
                    <span className="inline-flex items-center gap-1.5">
                      <TravelModeIcon mode="transit" />
                      {language === "zh" ? "公交地铁" : "Transit"}
                    </span>
                  </SelectItem>
                  <SelectItem value="walking">
                    <span className="inline-flex items-center gap-1.5">
                      <TravelModeIcon mode="walking" />
                      {language === "zh" ? "步行" : "Walking"}
                    </span>
                  </SelectItem>
                  <SelectItem value="cycling">
                    <span className="inline-flex items-center gap-1.5">
                      <TravelModeIcon mode="cycling" />
                      {language === "zh" ? "骑行" : "Cycling"}
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Route Summary Pills */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-50 border border-gray-200">
                <MapPin className="w-3 h-3 text-brand-500" />
                {language === "zh" ? `${visibleMarkers.length} 站` : plural(visibleMarkers.length, "stop")}
              </span>
              {isRouting ? (
                <span className="inline-flex items-center gap-1 text-brand-600">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {language === "zh" ? "规划路线中…" : "Routing…"}
                </span>
              ) : (
                hasStats && (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-50 border border-gray-200">
                      <Route className="w-3 h-3 text-sky-500" />
                      {formatDistance(dayTotalDist, language)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-50 border border-gray-200">
                      <Clock className="w-3 h-3 text-emerald-500" />
                      {formatDuration(dayTotalDur, language)}
                    </span>
                  </>
                )
              )}
            </div>
          </div>

          {/* Stops Timeline */}
          <div className="p-3 space-y-1">
            {currentDay?.description && (
              <p className="text-xs text-gray-500 leading-relaxed pb-2 px-1">{currentDay.description}</p>
            )}
            {guide.unlocked && guide.accessExpiresAt && (
              <p className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                {getPassLabel(guide.passType || "1day", language === "zh")}
                {language === "zh" ? "有效期至 " : " access ends "}
                {formatPassEnd(guide.accessExpiresAt, language === "zh")}
              </p>
            )}
            {!effectiveUnlocked && (
              <div className="mb-3 rounded-2xl bg-brand-50 border border-brand-200 p-4 space-y-2.5">
                <p className="flex items-center gap-2 text-brand-900 font-bold text-sm">
                  <Lock className="w-4 h-4" />
                  {guide.passExpired
                    ? language === "zh"
                      ? `你的${getPassLabel(guide.expiredPassType || "1day", true)}已过期`
                      : `Your ${getPassLabel(guide.expiredPassType || "1day", false).toLowerCase()} access has ended`
                    : language === "zh"
                    ? `${guide.totalStops} 站内容待解锁`
                    : `${plural(guide.totalStops, "stop")} locked`}
                </p>
                <p className="text-xs text-gray-600 leading-relaxed">
                  {language === "zh"
                    ? "输入创作者给你的分享码，即可查看地图、站点和贴士。"
                    : "Enter a code from the creator to see the map, stops and tips."}
                  {creatorContact && (
                    <>
                      {language === "zh" ? " 联系创作者：" : " Contact: "}
                      <span className="font-semibold text-brand-800 select-all break-all">{creatorContact}</span>
                    </>
                  )}
                </p>
                <Button
                  size="sm"
                  onClick={handleUnlock}
                  className="w-full rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold text-xs h-9"
                >
                  <Unlock className="w-3.5 h-3.5 mr-1.5" />
                  {guide.isOwner
                    ? language === "zh"
                      ? "切回创作者视角"
                      : "Return to Creator View"
                    : language === "zh"
                    ? "输入分享码解锁"
                    : "Unlock with a code"}
                </Button>
              </div>
            )}

            {visibleMarkers.map((m, idx) => {
              const legKey = `${selectedDay}-${idx}`;
              const legStat = routeLegStats[legKey];

              if (m.locked) {
                return (
                  <div
                    key={m.id}
                    onClick={handleUnlock}
                    className="cursor-pointer rounded-xl border border-dashed border-amber-300 bg-amber-50/40 p-3 flex items-center gap-3 hover:bg-amber-50 transition mb-2"
                  >
                    <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center flex-shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-gray-700">
                        {language === "zh" ? `第 ${idx + 1} 站 · 待解锁` : `Stop ${idx + 1} · Locked`}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {language === "zh"
                          ? "输入分享码后查看定位与贴士"
                          : "Click to unlock location & tips"}
                      </p>
                    </div>
                  </div>
                );
              }

              const meta = parseMarkerDescription(m.description);
              const lng = parseFloat(m.lng || "0");
              const lat = parseFloat(m.lat || "0");

              return (
                <div key={m.id}>
                  <div
                    onClick={() => {
                      setSelectedSpot({
                        dayIndex: selectedDay,
                        trackIndex: idx,
                        title: m.title,
                        type: m.type,
                        description: m.description,
                        lng,
                        lat,
                        dayColor,
                      });
                      if (mapInstance && !Number.isNaN(lng) && !Number.isNaN(lat)) {
                        mapInstance.flyTo({ center: [lng, lat], zoom: 15, duration: 700 });
                      }
                    }}
                    className={cn(
                      "cursor-pointer rounded-xl border bg-white p-3 transition",
                      selectedSpot?.trackIndex === idx && selectedSpot?.dayIndex === selectedDay
                        ? "border-brand-400 ring-2 ring-brand-100 shadow-md"
                        : "border-gray-100 hover:border-brand-300 hover:shadow-md"
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5"
                        style={{ backgroundColor: dayColor }}
                      >
                        {idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-semibold text-sm text-gray-900 min-w-0">
                            <button type="button" className="max-w-full text-left truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              {m.title}
                            </button>
                          </h4>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <span className="text-[10px] font-medium text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                              {getMarkerLabel(m.type, language)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNavTarget({ title: m.title, lng, lat });
                              }}
                              className="tap-area w-8 h-8 -my-1 rounded-lg hover:bg-brand-50 text-gray-500 hover:text-brand-600 flex items-center justify-center transition"
                              title={language === "zh" ? "导航前往" : "Navigate"}
                              aria-label={language === "zh" ? `导航前往${m.title}` : `Navigate to ${m.title}`}
                            >
                              <Navigation className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {meta.summary && (
                          <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed">
                            {meta.summary}
                          </p>
                        )}
                        <PhotoCount count={meta.images?.length} className="mt-1.5" />
                        {(meta.ticket || meta.duration || meta.entrance) && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {meta.ticket && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-pink-700 bg-pink-50 rounded px-1.5 py-0.5">
                                <Ticket className="w-2.5 h-2.5" /> {meta.ticket}
                              </span>
                            )}
                            {meta.duration && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">
                                <Clock className="w-2.5 h-2.5" /> {meta.duration}
                              </span>
                            )}
                            {meta.entrance && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-sky-700 bg-sky-50 rounded px-1.5 py-0.5">
                                <DoorOpen className="w-2.5 h-2.5" /> {meta.entrance}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Per-leg travel time, distance & expandable transit plan */}
                  {idx < visibleMarkers.length - 1 && !visibleMarkers[idx + 1]?.locked && (
                    <div className="pl-5 py-1">
                      <div className="flex items-start gap-2">
                        <div className="w-0.5 self-stretch min-h-[18px] bg-brand-200 rounded-full mt-0.5" />
                        {legStat ? (
                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (legStat.transitSteps?.length) {
                                  setExpandedTransitLegs((prev) => ({
                                    ...prev,
                                    [legKey]: !prev[legKey],
                                  }));
                                }
                              }}
                              className={cn(
                                "tap-area inline-flex flex-wrap items-center gap-1.5 text-[11px] text-gray-600 bg-gray-50 border border-gray-200/80 rounded-xl px-2.5 py-1 text-left transition",
                                legStat.transitSteps?.length
                                  ? "hover:bg-brand-50 hover:border-brand-200 cursor-pointer"
                                  : "cursor-default"
                              )}
                            >
                              <TravelModeIcon mode={legStat.mode || transportMode} />
                              {legStat.transitSummary && (
                                <span className="font-semibold text-brand-700">
                                  {legStat.transitSummary}
                                </span>
                              )}
                              <span className="font-medium text-gray-800">
                                {formatDuration(legStat.duration, language)}
                              </span>
                              <span className="text-gray-300">·</span>
                              <span>{formatDistance(legStat.distance, language)}</span>
                              {legStat.transitCost ? (
                                <>
                                  <span className="text-gray-300">·</span>
                                  <span className="font-semibold text-amber-700">
                                    ¥{legStat.transitCost}
                                  </span>
                                </>
                              ) : null}
                              {legStat.transitSteps && legStat.transitSteps.length > 0 && (
                                <span className="text-[10px] text-brand-500 ml-0.5">
                                  {expandedTransitLegs[legKey]
                                    ? language === "zh"
                                      ? "收起"
                                      : "Hide"
                                    : language === "zh"
                                    ? "换乘详情"
                                    : "Details"}
                                </span>
                              )}
                            </button>

                            {expandedTransitLegs[legKey] &&
                              legStat.transitSteps &&
                              legStat.transitSteps.length > 0 && (
                                <div className="mt-1.5 p-2.5 rounded-xl bg-brand-50/70 border border-brand-100 space-y-1.5 text-[11px] text-gray-700">
                                  {legStat.transitSteps.map((st, sIdx) => (
                                    <div key={sIdx} className="flex items-start gap-1.5">
                                      <TravelModeIcon mode={st.type} className="mt-0.5 text-brand-600" />
                                      <span className="leading-snug">{st.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        ) : (
                          <ChevronDown className="w-3 h-3 text-gray-300" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {effectiveUnlocked && guide.canClone && (
              <Button
                disabled={cloning}
                onClick={handleClone}
                className="sm:hidden w-full h-11 mt-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
              >
                {cloning ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <BookmarkPlus className="w-4 h-4 mr-1.5" />
                )}
                {language === "zh" ? "克隆到我的行程" : "Clone to my trips"}
              </Button>
            )}

            {effectiveUnlocked && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 pt-3 pb-4">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {language === "zh" ? "已展示全部完整攻略内容 · 点击地图标记可查看详情" : "Showing complete guide"}
              </div>
            )}
          </div>
          </div>
          )}
          </div>
        </div>

        {/* Right Interactive Map */}
        {/* min-h keeps the "Show map" bar while the panel grows over the map */}
        <div className="flex-1 min-h-[44px] relative overflow-hidden">
          {/* Phone: hide the map downward / bring it back. The map stays mounted underneath */}
          {isMobileMapHidden ? (
            <button
              type="button"
              data-nav-hide
              onClick={() => setIsMobileMapHidden(false)}
              aria-expanded={false}
              className="md:hidden absolute inset-0 z-50 px-4 flex items-center justify-between bg-brand-50 hover:bg-brand-100 border-t border-brand-100 text-xs font-semibold text-brand-700"
            >
              <span className="flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                {language === "zh" ? "显示地图" : "Show map"}
              </span>
              <ChevronUp className="w-4 h-4 ml-2 flex-shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              data-nav-hide
              onClick={hideMobileMap}
              aria-expanded={true}
              aria-label={language === "zh" ? "向下收起地图" : "Hide map"}
              className="md:hidden absolute top-2.5 left-1/2 -translate-x-1/2 z-50 h-10 pl-3 pr-3.5 rounded-full bg-white/95 shadow-lg border border-brand-100 text-gray-700 hover:text-brand-700 hover:bg-brand-50 flex items-center gap-1 text-xs font-medium transition-colors"
            >
              <ChevronDown className="w-4 h-4 text-brand-600" />
              {language === "zh" ? "收起地图" : "Hide map"}
            </button>
          )}

          {canLoadMap && (
            <MapboxMap
              className="w-full h-full"
              readOnly={true}
              autoGeolocate={false}
              onAddOneMarker={() => {}}
              onLoadMap={renderDayOnMap}
              openCreateMarkerDialog={() => {}}
              createMarkerDialogIsOpen={false}
            />
          )}

          {/* Gate over the map until a code is redeemed */}
          {!effectiveUnlocked && guide.isCodeGated && (
            <div className={cn(
              "absolute inset-0 z-40 flex items-center justify-center p-6",
              canLoadMap ? "bg-[#0b0d1b]/75 backdrop-blur-lg" : "bg-[#0a1626]"
            )}>
              <div className="max-w-sm w-full rounded-3xl bg-white/10 border border-white/15 p-6 sm:p-7 text-center text-white shadow-2xl space-y-4">
                <div className="w-20 h-20 rounded-2xl overflow-hidden mx-auto ring-2 ring-amber-300/70 shadow-[0_12px_36px_rgba(29,135,204,0.45)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/paid-lock.webp"
                    alt=""
                    width={80}
                    height={80}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold">{guide.name}</h3>
                  <p className="text-xs text-gray-300 mt-1.5 leading-relaxed">
                    {language === "zh"
                      ? `${guide.itineraryDays.length} 天 · ${guide.totalStops} 站。输入分享码后即可查看完整地图和导航。`
                      : `${plural(guide.itineraryDays.length, "day")} · ${plural(guide.totalStops, "stop")}. Enter a code to open the full map and navigation.`}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={handleUnlock}
                  className="w-full h-11 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-bold"
                >
                  <KeyRound className="w-4 h-4 mr-2" />
                  {guide.isOwner
                    ? language === "zh"
                      ? "退出访客视角"
                      : "Exit Preview"
                    : language === "zh"
                    ? "输入分享码解锁"
                    : "Unlock with a code"}
                </Button>
                <button
                  type="button"
                  onClick={handleShowReviews}
                  className="text-sm font-semibold text-white/90 hover:text-white underline underline-offset-4"
                >
                  {language === "zh" ? `先看看评价（${reviews.length}）` : `Read reviews (${reviews.length})`}
                </button>
              </div>
            </div>
          )}

          {/* Fit View Button */}
          {effectiveUnlocked && (
            <button
              type="button"
              onClick={handleFitView}
              className="absolute bottom-[4.5rem] left-3 z-30 h-11 md:h-9 px-3.5 md:px-3 rounded-full bg-white/95 shadow-lg border border-brand-100 text-gray-700 hover:text-brand-700 hover:bg-brand-50 flex items-center gap-1.5 text-xs font-medium transition-colors"
              title={language === "zh" ? "一键居中显示全部标记" : "Fit all markers"}
            >
              <Crosshair className="w-3.5 h-3.5 text-brand-600" />
              <span>{language === "zh" ? "居中" : "Fit"}</span>
            </button>
          )}

          {/* Built-in 3D Turn-by-Turn In-App Navigator */}
          {activeNavDest && (
            <InAppNavigator
              mapInstance={mapInstance}
              destination={activeNavDest}
              initialMode={(transportMode as "walking" | "driving" | "cycling" | "transit") || "walking"}
              onClose={() => setActiveNavDest(null)}
            />
          )}

          <SpotDetailCard
            spot={selectedSpot}
            mapInstance={mapInstance}
            hideOnMobile={true}
            onClose={() => setSelectedSpot(null)}
            onNavigate={(spot) => setNavTarget({ title: spot.title, lng: spot.lng, lat: spot.lat })}
          />
        </div>
      </div>

      {/* Unlock with a code */}
      <Dialog open={showUnlockModal} onOpenChange={setShowUnlockModal}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="w-5 h-5 text-brand-600" />
              {language === "zh" ? "输入分享码解锁" : "Unlock with a code"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRedeemCode} className="space-y-3 pt-1">
            <p className="text-sm text-gray-600 leading-relaxed">
              {language === "zh"
                ? "1 日码可查看 24 小时；永久卡会把完整路线保存到你的账号；阅读订阅码 30 天内可查看该创作者的全部公开路线。"
                : "A 1-day code opens the route for 24 hours. A permanent code saves it to your account. A subscription code opens all of this creator's public routes for 30 days."}
            </p>
            <div className="flex gap-2">
              <Input
                value={redeemCodeInput}
                onChange={(e) => {
                  setRedeemCodeInput(e.target.value.toUpperCase());
                  setRedeemError(null);
                }}
                aria-label={language === "zh" ? "分享码" : "Code"}
                aria-invalid={Boolean(redeemError)}
                placeholder="PPG-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 uppercase font-mono text-sm bg-white rounded-xl h-10"
              />
              <Button
                type="submit"
                disabled={redeeming || !redeemCodeInput.trim()}
                className="h-10 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold px-4"
              >
                {redeeming ? <Loader2 className="w-4 h-4 animate-spin" /> : language === "zh" ? "兑换" : "Redeem"}
              </Button>
            </div>
            {redeemError && (
              <p role="alert" className="text-sm text-red-600">
                {redeemError}
              </p>
            )}
            {creatorContact && (
              <p className="text-sm text-gray-600">
                {language === "zh" ? "还没有码？联系创作者：" : "No code yet? Contact the creator: "}
                <span className="font-semibold text-brand-800 select-all break-all">{creatorContact}</span>
              </p>
            )}
          </form>
        </DialogContent>
      </Dialog>

      {/* Navigation App Selector Dialog */}
      <Dialog open={!!navTarget} onOpenChange={(open) => !open && setNavTarget(null)}>
        <DialogContent className="sm:max-w-[360px]">
          <DialogHeader>
            <DialogTitle className="text-base">
              {language === "zh" ? `导航前往：${navTarget?.title}` : `Navigate to ${navTarget?.title}`}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            {/* Primary: Built-in In-App 3D Navigation */}
            <button
              onClick={() => {
                if (navTarget) {
                  // Trigger iOS compass permission directly inside user click gesture
                  requestCompassPermission();
                  setIsMobileMapHidden(false);
                  setIsMobilePanelCollapsed(true);
                  setActiveNavDest(navTarget);
                  setSelectedSpot(null);
                  setNavTarget(null);
                }
              }}
              className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white shadow-md transition text-left"
            >
              <Compass className="w-6 h-6 flex-shrink-0" aria-hidden="true" />
              <div className="flex-1">
                <div className="text-sm font-bold">
                  {language === "zh" ? "站内 3D 实时导航（推荐）" : "Start In-App 3D Navigation"}
                </div>
                <div className="text-[11px] text-emerald-100">
                  {language === "zh"
                    ? "无需跳转 App · 支持语音播报 & 公交/步行/驾车"
                    : "No external app needed · Voice & transit supported"}
                </div>
              </div>
            </button>

            <p className="text-[11px] text-gray-500 pt-1">
              {language === "zh" ? "或调用第三方地图 App：" : "Or open in external map app:"}
            </p>
            {getAvailableMapApps().map((app: MapApp) => (
              <button
                key={app.name}
                onClick={() => {
                  if (navTarget) {
                    openInMapApp(app, navTarget);
                    setNavTarget(null);
                  }
                }}
                className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 hover:border-brand-300 hover:bg-brand-50/50 transition text-left"
              >
                <span className="text-xl">{app.icon}</span>
                <span className="text-sm font-semibold text-gray-800">{app.name}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
