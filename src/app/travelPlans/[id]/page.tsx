"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import mapboxgl from "mapbox-gl";
import MapboxMap from "@/components/mapbox";
import { useMapStore } from "@/app/store/mapStore";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { http, API_BASE_URL } from "@/lib/http";
import { toast } from "@/components/ui/toaster";
import { SpotDetailCard, SpotDetailData } from "@/components/SpotDetailCard";
import { InAppNavigator, NavDestination, requestCompassPermission } from "@/components/InAppNavigator";
import { parseMarkerDescription, hasRichGuideMeta } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { getAvailableMapApps, openInMapApp, type MapApp } from "@/lib/mapUtils";
import { downloadItineraryMarkdown } from "@/lib/exportItinerary";
import { DAY_COLORS, RouteLegStat } from "@/components/traveTracks";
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
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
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
  Sparkles,
  Navigation,
  Share2,
  Pencil,
  Route,
  Crosshair,
  MapPin,
  ShieldCheck,
  Star,
  MessageSquare,
  KeyRound,
  CreditCard,
  QrCode,
  Send,
} from "lucide-react";

interface GuideReview {
  id: number;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface CreatorPublicProfile {
  displayName?: string;
  bio?: string;
  paymentQrUrl?: string;
  paymentNote?: string;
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
  price: number;
  isPaid: boolean;
  currencyCode: string;
  views: number;
  favoritesCount: number;
  salesCount: number;
  isFavorited: boolean;
  isOwner: boolean;
  unlocked: boolean;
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

export default function MarketplaceGuideDetailPage() {
  const params = useParams();
  const router = useRouter();
  const guideId = params?.id as string;

  const { isAuthenticated, user, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const [guide, setGuide] = useState<MarketGuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [selectedSpot, setSelectedSpot] = useState<SpotDetailData | null>(null);
  const [acquiring, setAcquiring] = useState(false);
  const [cloning, setCloning] = useState(false);

  // Sidebar tab: itinerary vs reviews
  const [sidebarTab, setSidebarTab] = useState<"itinerary" | "reviews">("itinerary");
  const [reviews, setReviews] = useState<GuideReview[]>([]);
  const [avgRating, setAvgRating] = useState<number>(0);
  const [creatorProfile, setCreatorProfile] = useState<CreatorPublicProfile | null>(null);
  const [creemEnabled, setCreemEnabled] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Checkout / Redeem dialog
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [redeemCodeInput, setRedeemCodeInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [creemLoading, setCreemLoading] = useState(false);
  const [stripeLoading, setStripeLoading] = useState(false);

  // Owner preview toggle: lets creator preview what an unpaid buyer sees
  const [previewAsBuyer, setPreviewAsBuyer] = useState(false);

  // Route drawing & transit state
  const [transportMode, setTransportMode] = useState<string>("driving");
  const [isRouting, setIsRouting] = useState(false);
  const [routeLegStats, setRouteLegStats] = useState<Record<string, RouteLegStat>>({});
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<string, boolean>>({});

  // Map App Navigation dialog & built-in In-App Navigator
  const [navTarget, setNavTarget] = useState<{ title: string; lng: number; lat: number } | null>(null);
  const [activeNavDest, setActiveNavDest] = useState<NavDestination | null>(null);
  const [isMobilePanelCollapsed, setIsMobilePanelCollapsed] = useState(false);

  // Resize Mapbox when collapsing/expanding mobile upper panel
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
  }, [isMobilePanelCollapsed, mapInstance]);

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
      await ensureToken();
      const res = (await http.get(`/api/marketplace/${guideId}`, {
        requiresAuth: false,
        optionalAuth: true,
      })) as any;
      if (res?.data) {
        setGuide(res.data);
      } else {
        setError(language === "zh" ? "未找到该攻略" : "Guide not found");
      }
    } catch {
      setError(language === "zh" ? "加载攻略失败或该攻略未公开" : "Failed to load guide");
    } finally {
      setLoading(false);
    }
  }, [guideId, ensureToken, language]);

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
        setCreemEnabled(Boolean(res.data.creemEnabled));
        setStripeEnabled(Boolean(res.data.stripeEnabled));
      }
    } catch {
      // non-fatal
    }
  }, [guideId]);

  useEffect(() => {
    fetchGuide();
    fetchExtras();
  }, [fetchGuide, fetchExtras]);

  // Detect return from Creem checkout (?creem=success) and poll/refresh unlock state
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("creem") === "success" || sp.get("paid") === "1") {
      toast.success(
        language === "zh"
          ? "支付已完成！正在同步解锁完整攻略…"
          : "Payment complete! Unlocking full guide…"
      );
      const t1 = setTimeout(() => fetchGuide(), 1200);
      const t2 = setTimeout(() => fetchGuide(), 3500);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [fetchGuide, language]);

  // Effective unlocked state (supports creator's "Preview as Buyer" mode)
  const effectiveUnlocked = guide
    ? guide.isOwner && guide.isPaid && previewAsBuyer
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

  // Compute visible markers for the selected day (respecting previewAsBuyer)
  const getVisibleDayMarkers = useCallback((): MarketMarker[] => {
    if (!guide) return [];
    const day = guide.itineraryDays[selectedDay];
    if (!day) return [];
    if (effectiveUnlocked) return day.markers;
    // Strict zero-preview: ALL markers are locked until paid/redeemed
    return day.markers.map((m) => ({
      ...m,
      title: language === "zh" ? "付费解锁后查看完整地点与攻略" : "Unlock to view stop & tips",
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
      clearRouteLayers();
      setRouteLegStats({});
      if (unlockedPts.length < 2) return;

      routeAbortRef.current?.abort();
      const controller = new AbortController();
      routeAbortRef.current = controller;

      setIsRouting(true);
      const isTransit = mode === "transit";
      const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];
      const nextStats: Record<string, RouteLegStat> = {};

      try {
        for (let i = 0; i < unlockedPts.length - 1; i++) {
          if (controller.signal.aborted) return;
          const from = unlockedPts[i];
          const to = unlockedPts[i + 1];

          try {
            let geometry: any = null;

            if (isTransit) {
              const resp = await fetch(`${API_BASE_URL}/api/route/transit`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  origin: { lng: from.lng, lat: from.lat },
                  destination: { lng: to.lng, lat: to.lat },
                }),
                signal: controller.signal,
              });
              const transitRes = await resp.json();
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
                const waypoints = `${parseFloat(from.lng!)},${parseFloat(from.lat!)};${parseFloat(to.lng!)},${parseFloat(to.lat!)}`;
                const fbResp = await fetch(
                  `https://api.mapbox.com/directions/v5/mapbox/walking/${waypoints}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`,
                  { signal: controller.signal }
                );
                const fbData = await fbResp.json();
                if (fbData.routes?.[0]) {
                  geometry = fbData.routes[0].geometry;
                  nextStats[`${selectedDay}-${i}`] = {
                    distance: fbData.routes[0].distance || 0,
                    duration: fbData.routes[0].duration || 0,
                    mode: "walking",
                  };
                }
              }
            } else {
              const waypoints = `${parseFloat(from.lng!)},${parseFloat(from.lat!)};${parseFloat(to.lng!)},${parseFloat(to.lat!)}`;
              const resp = await fetch(
                `https://api.mapbox.com/directions/v5/mapbox/${mode}/${waypoints}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`,
                { signal: controller.signal }
              );
              const data = await resp.json();
              if (controller.signal.aborted) return;
              if (data.routes?.[0]) {
                geometry = data.routes[0].geometry;
                nextStats[`${selectedDay}-${i}`] = {
                  distance: data.routes[0].distance || 0,
                  duration: data.routes[0].duration || 0,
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
    if (!mapInstance || !guide) return;
    clearMarkers();

    const visibleMarkers = getVisibleDayMarkers();
    const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];
    const bounds = new mapboxgl.LngLatBounds();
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

      const marker = new mapboxgl.Marker({ element: el, anchor: "bottom" })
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
    if (!mapInstance) return;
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
    const bounds = new mapboxgl.LngLatBounds();
    visibleMarkers.forEach((m) => bounds.extend([parseFloat(m.lng!), parseFloat(m.lat!)]));
    mapInstance.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 60, right: 60 },
      maxZoom: 14,
      duration: 800,
    });
  };

  const handleCopyShareUrl = async () => {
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
      toast.success(language === "zh" ? "已复制攻略链接，快去分享吧！" : "Guide link copied!");
    } catch {
      toast.error(language === "zh" ? "复制失败，请手动复制浏览器地址栏" : "Copy failed");
    }
  };

  const handleToggleFavorite = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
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

  const handleUnlock = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
      return;
    }
    if (guide.isOwner && previewAsBuyer) {
      setPreviewAsBuyer(false);
      toast.info(language === "zh" ? "已切回创作者完整视角" : "Returned to creator view");
      return;
    }
    if (guide.isPaid) {
      setShowCheckoutModal(true);
      return;
    }
    setAcquiring(true);
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/acquire`, {});
      toast.success(language === "zh" ? "已成功解锁完整攻略！" : "Full guide unlocked!");
      await fetchGuide();
    } catch {
      toast.error(language === "zh" ? "解锁失败，请重试" : "Failed to unlock guide");
    } finally {
      setAcquiring(false);
    }
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guide || !redeemCodeInput.trim()) return;
    setRedeeming(true);
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/redeem`, {
        code: redeemCodeInput.trim().toUpperCase(),
      });
      toast.success(language === "zh" ? "兑换成功！已解锁全部完整攻略 🎉" : "Redeemed! Full guide unlocked 🎉");
      setRedeemCodeInput("");
      setShowCheckoutModal(false);
      await fetchGuide();
    } catch (err: any) {
      toast.error(
        language === "zh"
          ? "兑换码无效或已被使用，请检查后重试"
          : "Invalid or already used redeem code"
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleCreemCheckout = async () => {
    if (!guide) return;
    setCreemLoading(true);
    try {
      await ensureToken();
      const res = (await http.post(`/api/marketplace/${guide.id}/creem-checkout`, {
        origin: window.location.origin,
      })) as any;
      if (res?.data?.url) {
        window.location.href = res.data.url;
      } else {
        toast.error(language === "zh" ? "创建 Creem 支付会话失败" : "Failed to create Creem checkout");
      }
    } catch {
      toast.error(
        language === "zh"
          ? "在线支付暂未配置，请先使用创作者收款码 + 兑换码解锁"
          : "Online checkout not configured yet, please use redeem code"
      );
    } finally {
      setCreemLoading(false);
    }
  };

  const handleStripeCheckout = async () => {
    if (!guide) return;
    setStripeLoading(true);
    try {
      await ensureToken();
      const res = (await http.post(`/api/marketplace/${guide.id}/stripe-checkout`, {
        successUrl: `${window.location.origin}/travelPlans/${guide.id}?paid=1`,
        cancelUrl: `${window.location.origin}/travelPlans/${guide.id}`,
      })) as any;
      if (res?.data?.checkoutUrl) {
        window.location.href = res.data.checkoutUrl;
      } else {
        toast.error(language === "zh" ? "创建支付会话失败" : "Failed to create checkout");
      }
    } catch {
      toast.error(language === "zh" ? "Stripe 支付暂未配置，请使用兑换码解锁" : "Stripe not configured");
    } finally {
      setStripeLoading(false);
    }
  };

  const handleSandboxUnlock = async () => {
    if (!guide) return;
    setAcquiring(true);
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/acquire`, {});
      toast.success(language === "zh" ? "演示通道已解锁完整攻略！" : "Unlocked via demo mode!");
      setShowCheckoutModal(false);
      await fetchGuide();
    } catch {
      toast.error(language === "zh" ? "解锁失败" : "Failed to unlock");
    } finally {
      setAcquiring(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guide) return;
    if (!isAuthenticated) {
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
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
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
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
      toast.error(language === "zh" ? "克隆失败，请确认已解锁该攻略" : "Failed to clone guide");
    } finally {
      setCloning(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full h-[calc(100vh-4rem)] flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-purple-600 animate-spin" />
      </div>
    );
  }

  if (error || !guide) {
    return (
      <div className="w-full h-[calc(100vh-4rem)] flex flex-col items-center justify-center gap-4 px-4">
        <p className="text-red-500 font-medium">{error}</p>
        <Link href="/travelPlans">
          <Button variant="outline">{language === "zh" ? "返回攻略市场" : "Back to Marketplace"}</Button>
        </Link>
      </div>
    );
  }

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

  const lockedCount = guide.isOwner && previewAsBuyer
    ? Math.max(0, guide.totalStops - 2)
    : guide.lockedStops;

  return (
    <div className="w-full h-[calc(100vh-4rem)] flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Bar */}
      <div className="bg-white border-b border-gray-200 px-4 py-2.5 flex items-center justify-between gap-3 flex-shrink-0 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/travelPlans">
            <Button variant="ghost" size="icon" className="w-9 h-9 rounded-xl">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-gray-900 text-base truncate">{guide.name}</h1>
              {guide.isPaid ? (
                <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-pink-500 text-white text-[11px] font-bold flex-shrink-0">
                  ¥{guide.price.toFixed(guide.price % 1 === 0 ? 0 : 2)}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold flex-shrink-0">
                  {language === "zh" ? "免费" : "FREE"}
                </span>
              )}
              {guide.isOwner && (
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-semibold">
                  {language === "zh" ? "我的攻略" : "Owner"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 text-xs text-gray-400 whitespace-nowrap overflow-hidden">
              <span className="inline-flex items-center gap-1 flex-shrink-0">
                <Eye className="w-3 h-3" /> {guide.views}
              </span>
              <span className="inline-flex items-center gap-1 flex-shrink-0">
                <Heart className="w-3 h-3" /> {guide.favoritesCount}
              </span>
              <span className="truncate">
                {guide.itineraryDays.length}{language === "zh" ? "天" : "d"} · {guide.totalStops}{language === "zh" ? "站" : " stops"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Creator quick controls: Preview as Buyer + Edit */}
          {guide.isOwner && guide.isPaid && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPreviewAsBuyer((v) => !v)}
              className={cn(
                "h-9 px-2.5 rounded-xl text-xs hidden lg:flex items-center gap-1.5",
                previewAsBuyer
                  ? "border-amber-400 bg-amber-50 text-amber-800"
                  : "border-gray-200 text-gray-600"
              )}
            >
              <Lock className="w-3.5 h-3.5" />
              {previewAsBuyer
                ? language === "zh"
                  ? "退出买家试看"
                  : "Exit Preview"
                : language === "zh"
                ? "预览买家视角"
                : "Buyer Preview"}
            </Button>
          )}
          {guide.isOwner && (
            <Link href={`/createTravelPlan?packetId=${guide.id}`}>
              <Button variant="outline" size="sm" className="h-9 px-2.5 rounded-xl text-xs hidden sm:flex items-center gap-1">
                <Pencil className="w-3.5 h-3.5" />
                {language === "zh" ? "编辑" : "Edit"}
              </Button>
            </Link>
          )}

          <Button
            variant="outline"
            size="icon"
            onClick={handleCopyShareUrl}
            className="w-9 h-9 rounded-xl text-gray-600"
            title={language === "zh" ? "复制攻略链接" : "Copy guide link"}
          >
            <Share2 className="w-4 h-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleToggleFavorite}
            className="h-9 px-2.5 rounded-xl"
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
                onClick={() => {
                  downloadItineraryMarkdown(guide.name, guide.description, guide.itineraryDays, language);
                  toast.success(language === "zh" ? "已导出 Markdown 行程单" : "Exported (.md)");
                }}
                className="h-9 px-2.5 rounded-xl"
              >
                <Download className="w-4 h-4 sm:mr-1" />
                <span className="hidden md:inline text-xs">
                  {language === "zh" ? "导出" : "Export"}
                </span>
              </Button>
              <Button
                size="sm"
                disabled={cloning}
                onClick={handleClone}
                className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 shadow-sm"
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
            </>
          ) : (
            <Button
              size="sm"
              disabled={acquiring}
              onClick={handleUnlock}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 hover:from-amber-600 hover:to-pink-600 text-white border-0 shadow-md"
            >
              {acquiring ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
              ) : (
                <Unlock className="w-4 h-4 mr-1.5" />
              )}
              <span className="text-xs font-semibold">
                {language === "zh"
                  ? `解锁完整攻略 (¥${guide.price})`
                  : `Unlock (¥${guide.price})`}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar (Desktop) / Upper Collapsible Info Panel (Mobile) */}
        <div
          className={cn(
            "w-full md:w-[420px] md:h-full bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col min-h-0 overflow-hidden transition-[height] duration-250 ease-out",
            isMobilePanelCollapsed ? "h-[44px]" : "h-[55%]"
          )}
        >
          {/* Mobile Collapse/Expand Bar — always visible so user can maximize map anytime */}
          <button
            type="button"
            onClick={() => setIsMobilePanelCollapsed((v) => !v)}
            className="md:hidden h-[44px] px-4 flex items-center justify-between bg-purple-50/70 hover:bg-purple-50 border-b border-purple-100 flex-shrink-0 text-xs font-semibold text-purple-700"
          >
            <span className="truncate">
              {isMobilePanelCollapsed
                ? language === "zh"
                  ? `展开路线与攻略（${guide.itineraryDays.length}天 · ${guide.totalStops}站）`
                  : `Expand Itinerary (${guide.totalStops} stops)`
                : language === "zh"
                ? "收起路线面板，全屏看地图"
                : "Collapse panel for full-screen map"}
            </span>
            <span className="ml-2 flex-shrink-0">
              {isMobilePanelCollapsed ? "▼" : "▲"}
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
          <div className="flex border-b border-gray-200 px-3 pt-1 bg-white flex-shrink-0">
            <button
              onClick={() => setSidebarTab("itinerary")}
              className={cn(
                "flex-1 py-2 text-xs font-semibold border-b-2 transition",
                sidebarTab === "itinerary"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              )}
            >
              {language === "zh" ? "路线与攻略" : "Itinerary"}
            </button>
            <button
              onClick={() => setSidebarTab("reviews")}
              className={cn(
                "flex-1 py-2 text-xs font-semibold border-b-2 transition flex items-center justify-center gap-1.5",
                sidebarTab === "reviews"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                {language === "zh" ? "评价与作者" : "Reviews"} ({reviews.length})
              </span>
              {avgRating > 0 && (
                <span className="inline-flex items-center text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full">
                  ★ {avgRating}
                </span>
              )}
            </button>
          </div>

          {sidebarTab === "reviews" ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Creator Profile Card */}
              <div className="rounded-2xl bg-gradient-to-br from-purple-50 to-pink-50 border border-purple-100 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-gray-900">
                    {creatorProfile?.displayName || (language === "zh" ? "攻略创作者" : "Guide Creator")}
                  </p>
                  {avgRating > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {avgRating} ({reviews.length})
                    </span>
                  )}
                </div>
                {creatorProfile?.bio && (
                  <p className="text-xs text-gray-600 leading-relaxed">{creatorProfile.bio}</p>
                )}
                {creatorProfile?.contactInfo && (
                  <p className="text-[11px] text-purple-700 font-medium">
                    {language === "zh" ? "联系作者：" : "Contact: "}
                    {creatorProfile.contactInfo}
                  </p>
                )}
              </div>

              {/* Write a Review Form */}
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
                        className="p-0.5"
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
                  className="w-full h-8 rounded-xl text-xs bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
                >
                  {submittingReview ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : (
                    <Send className="w-3.5 h-3.5 mr-1" />
                  )}
                  {language === "zh" ? "发布评价" : "Post Review"}
                </Button>
              </form>

              {/* Review List */}
              {reviews.length === 0 ? (
                <div className="text-center py-8 text-xs text-gray-400">
                  {language === "zh" ? "还没有人评价，来抢沙发吧 ✨" : "No reviews yet. Be the first!"}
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
                      <p className="text-[10px] text-gray-400">
                        {new Date(rev.createdAt).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* Guide Summary + Value Highlights (scrolls naturally with itinerary on mobile) */}
          <div className="px-4 py-2.5 bg-gradient-to-br from-purple-50/70 via-pink-50/40 to-white border-b border-purple-100 space-y-1.5">
            {guide.description && (
              <p className="text-xs text-gray-700 leading-relaxed">{guide.description}</p>
            )}
            <div className="flex flex-wrap gap-1.5 text-[11px] text-purple-700">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-purple-100 font-medium">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                {language === "zh" ? "精准地图打点" : "Verified Map Pins"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-purple-100 font-medium">
                🚌 {language === "zh" ? "公交/地铁换乘" : "Transit Routes"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-purple-100 font-medium">
                🧭 {language === "zh" ? "站内实时导航" : "1-Tap Navigation"}
              </span>
            </div>
          </div>

          {/* Day Tabs + Transport Mode Selector (sticky inside scrollable pane) */}
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur px-3 py-2 border-b border-gray-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {guide.itineraryDays.map((d, idx) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setSelectedDay(idx);
                      setSelectedSpot(null);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition",
                      selectedDay === idx
                        ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    )}
                  >
                    {formatDayTabLabel(d, idx, language)}
                  </button>
                ))}
              </div>

              <Select value={transportMode} onValueChange={setTransportMode}>
                <SelectTrigger className="w-[106px] h-8 rounded-xl text-xs flex-shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="driving">{language === "zh" ? "🚗 驾车" : "Driving"}</SelectItem>
                  <SelectItem value="transit">{language === "zh" ? "🚌 公交地铁" : "Transit"}</SelectItem>
                  <SelectItem value="walking">{language === "zh" ? "🚶 步行" : "Walking"}</SelectItem>
                  <SelectItem value="cycling">{language === "zh" ? "🚲 骑行" : "Cycling"}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Route Summary Pills */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-50 border border-gray-200">
                <MapPin className="w-3 h-3 text-purple-500" />
                {visibleMarkers.length} {language === "zh" ? "站" : "stops"}
              </span>
              {isRouting ? (
                <span className="inline-flex items-center gap-1 text-purple-600">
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
            {!effectiveUnlocked && (
              <div className="mb-3 rounded-2xl bg-gradient-to-br from-amber-50 via-pink-50 to-purple-50 border border-amber-200 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  {language === "zh"
                    ? `免费试看前 2 站 · 还有 ${lockedCount} 站待解锁`
                    : `Free preview · ${lockedCount} more stops locked`}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  {language === "zh"
                    ? "解锁后即可在地图查看全部精准坐标、门票预约、推荐入口与独家避坑贴士，并支持一键克隆到自己的行程中二次编辑。"
                    : "Unlock to view all exact coordinates, ticket/entrance tips, and clone into your own editable plan."}
                </p>
                <Button
                  size="sm"
                  disabled={acquiring}
                  onClick={handleUnlock}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-white border-0 font-semibold text-xs h-9"
                >
                  {acquiring ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  {guide.isOwner && previewAsBuyer
                    ? language === "zh"
                      ? "退出买家试看，切回完整视角"
                      : "Return to Creator View"
                    : language === "zh"
                    ? `立即解锁全部 ${guide.totalStops} 个地点（测试通道直通）`
                    : `Unlock All ${guide.totalStops} Stops`}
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
                        {language === "zh" ? `第 ${idx + 1} 站 · 付费解锁内容` : `Stop ${idx + 1} · Locked`}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {language === "zh"
                          ? "点击解锁查看精准定位、门票与避坑贴士"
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
                        ? "border-purple-400 ring-2 ring-purple-100 shadow-md"
                        : "border-gray-100 hover:border-purple-300 hover:shadow-md"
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
                          <h4 className="font-semibold text-sm text-gray-900 truncate">{m.title}</h4>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <span className="text-[10px] font-medium text-purple-700 bg-purple-50 rounded-full px-2 py-0.5">
                              {getMarkerLabel(m.type, language)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNavTarget({ title: m.title, lng, lat });
                              }}
                              className="w-6 h-6 rounded-lg hover:bg-purple-50 text-gray-400 hover:text-purple-600 flex items-center justify-center transition"
                              title={language === "zh" ? "导航前往" : "Navigate"}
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
                        <div className="w-0.5 self-stretch min-h-[18px] bg-purple-200 rounded-full mt-0.5" />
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
                                "inline-flex flex-wrap items-center gap-1.5 text-[11px] text-gray-600 bg-gray-50 border border-gray-200/80 rounded-xl px-2.5 py-1 text-left transition",
                                legStat.transitSteps?.length
                                  ? "hover:bg-purple-50 hover:border-purple-200 cursor-pointer"
                                  : "cursor-default"
                              )}
                            >
                              <span>
                                {legStat.mode === "transit"
                                  ? "🚌"
                                  : transportMode === "walking"
                                  ? "🚶"
                                  : transportMode === "cycling"
                                  ? "🚲"
                                  : "🚗"}
                              </span>
                              {legStat.transitSummary && (
                                <span className="font-semibold text-purple-700">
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
                                  <span className="font-semibold text-amber-600">
                                    ¥{legStat.transitCost}
                                  </span>
                                </>
                              ) : null}
                              {legStat.transitSteps && legStat.transitSteps.length > 0 && (
                                <span className="text-[10px] text-purple-500 ml-0.5">
                                  {expandedTransitLegs[legKey]
                                    ? language === "zh"
                                      ? "收起"
                                      : "Hide"
                                    : language === "zh"
                                    ? "换乘详情 ▾"
                                    : "Details ▾"}
                                </span>
                              )}
                            </button>

                            {expandedTransitLegs[legKey] &&
                              legStat.transitSteps &&
                              legStat.transitSteps.length > 0 && (
                                <div className="mt-1.5 p-2.5 rounded-xl bg-purple-50/70 border border-purple-100 space-y-1.5 text-[11px] text-gray-700">
                                  {legStat.transitSteps.map((st, sIdx) => (
                                    <div key={sIdx} className="flex items-start gap-1.5">
                                      <span className="flex-shrink-0">
                                        {st.type === "subway"
                                          ? "🚇"
                                          : st.type === "bus"
                                          ? "🚌"
                                          : st.type === "railway"
                                          ? "🚄"
                                          : "🚶"}
                                      </span>
                                      <span className="leading-snug">{st.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-300">↓</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {effectiveUnlocked && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-600 pt-3 pb-4">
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
        <div className="flex-1 relative overflow-hidden">
          <MapboxMap
            className="w-full h-full"
            readOnly={true}
            autoGeolocate={false}
            onAddOneMarker={() => {}}
            onLoadMap={renderDayOnMap}
            openCreateMarkerDialog={() => {}}
            createMarkerDialogIsOpen={false}
          />

          {/* Full Blurred Paywall Gate over Map when Unpaid */}
          {!effectiveUnlocked && guide.isPaid && (
            <div className="absolute inset-0 z-40 bg-[#0b0d1b]/75 backdrop-blur-lg flex items-center justify-center p-6">
              <div className="max-w-sm w-full rounded-3xl bg-white/10 border border-white/15 p-6 sm:p-7 text-center text-white shadow-2xl space-y-4">
                <div className="w-20 h-20 rounded-2xl overflow-hidden mx-auto ring-2 ring-amber-300/70 shadow-[0_12px_36px_rgba(168,85,247,0.45)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/paid-lock.jpg"
                    alt="Locked guide"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <span className="inline-block px-3 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-200 text-xs font-bold mb-2">
                    {language === "zh" ? "付费专属地图攻略" : "Premium Map Guide"}
                  </span>
                  <h3 className="text-lg font-extrabold">{guide.name}</h3>
                  <p className="text-xs text-gray-300 mt-1.5 leading-relaxed">
                    {language === "zh"
                      ? `共 ${guide.itineraryDays.length} 天 · ${guide.totalStops} 个精选标点。为保护创作者版权，付费或兑换解锁后即可查看完整地图路线与 3D 导航。`
                      : `${guide.itineraryDays.length} days · ${guide.totalStops} curated stops. Pay or redeem a code to unlock the live map & 3D navigation.`}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setShowCheckoutModal(true)}
                  className="w-full h-11 rounded-2xl bg-gradient-to-r from-amber-500 via-pink-500 to-purple-600 hover:from-amber-600 hover:to-purple-700 text-white border-0 font-bold shadow-lg"
                >
                  <Unlock className="w-4 h-4 mr-2" />
                  {language === "zh"
                    ? `¥${guide.price} 立即解锁 / 输入兑换码`
                    : `Unlock for ¥${guide.price} / Redeem Code`}
                </Button>
              </div>
            </div>
          )}

          {/* Fit View Button */}
          <button
            onClick={handleFitView}
            className="absolute bottom-6 left-4 z-30 h-9 px-3 rounded-full bg-white/95 backdrop-blur-md shadow-lg border border-purple-100 text-gray-700 hover:text-purple-700 hover:bg-purple-50 flex items-center gap-1.5 text-xs font-medium transition"
            title={language === "zh" ? "一键居中显示全部标记" : "Fit all markers"}
          >
            <Crosshair className="w-3.5 h-3.5 text-purple-500" />
            <span>{language === "zh" ? "居中" : "Fit"}</span>
          </button>

          {/* Built-in 3D Turn-by-Turn In-App Navigator */}
          <InAppNavigator
            mapInstance={mapInstance}
            destination={activeNavDest}
            initialMode={(transportMode as "walking" | "driving" | "cycling" | "transit") || "walking"}
            onClose={() => setActiveNavDest(null)}
          />

          <SpotDetailCard
            spot={selectedSpot}
            mapInstance={mapInstance}
            hideOnMobile={true}
            onClose={() => setSelectedSpot(null)}
            onNavigate={(spot) => setNavTarget({ title: spot.title, lng: spot.lng, lat: spot.lat })}
          />
        </div>
      </div>

      {/* Checkout & Redeem Code Unlock Modal */}
      <Dialog open={showCheckoutModal} onOpenChange={setShowCheckoutModal}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Unlock className="w-5 h-5 text-amber-500" />
              {language === "zh"
                ? `解锁完整攻略 · ¥${guide.price.toFixed(guide.price % 1 === 0 ? 0 : 2)}`
                : `Unlock Full Guide · ¥${guide.price}`}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Option 1: Real Creem Automated Checkout (auto-shown when CREEM_API_KEY is configured) */}
            {creemEnabled && (
              <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-purple-900">
                  <span className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-purple-600" />
                    {language === "zh" ? "在线直付（自动即时解锁）" : "Instant Online Checkout"}
                  </span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                    Creem · Card / Alipay
                  </span>
                </div>
                <Button
                  disabled={creemLoading}
                  onClick={handleCreemCheckout}
                  className="w-full h-10 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0 font-semibold text-sm"
                >
                  {creemLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <CreditCard className="w-4 h-4 mr-1.5" />
                  )}
                  {language === "zh" ? `前往支付 ¥${guide.price}` : `Pay ¥${guide.price} Now`}
                </Button>
              </div>
            )}

            {/* Fallback: Stripe Checkout if explicitly configured */}
            {!creemEnabled && stripeEnabled && (
              <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-900">
                  <CreditCard className="w-4 h-4 text-purple-600" />
                  {language === "zh" ? "在线直付（自动即时解锁）" : "Instant Online Checkout"}
                </div>
                <Button
                  disabled={stripeLoading}
                  onClick={handleStripeCheckout}
                  className="w-full h-10 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0 font-semibold text-sm"
                >
                  {stripeLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <CreditCard className="w-4 h-4 mr-1.5" />
                  )}
                  {language === "zh" ? `前往支付 ¥${guide.price}` : `Pay ¥${guide.price}`}
                </Button>
              </div>
            )}

            {/* Option 2: Creator Payment QR + One-Time Redeem Code */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <QrCode className="w-4 h-4 text-amber-600" />
                {language === "zh" ? "扫码联系作者获取兑换码解锁" : "Redeem Unlock Code"}
              </div>

              {creatorProfile?.paymentQrUrl && (
                <div className="flex flex-col items-center bg-white rounded-xl p-3 border border-amber-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={creatorProfile.paymentQrUrl}
                    alt="Payment QR"
                    className="w-40 h-40 object-contain rounded-lg"
                  />
                </div>
              )}

              {(creatorProfile?.paymentNote || creatorProfile?.contactInfo) && (
                <div className="text-xs text-gray-600 space-y-1 bg-white/80 rounded-xl p-2.5 border border-amber-100">
                  {creatorProfile.paymentNote && <p>{creatorProfile.paymentNote}</p>}
                  {creatorProfile.contactInfo && (
                    <p className="font-semibold text-purple-700">
                      {language === "zh" ? "联系方式：" : "Contact: "}
                      {creatorProfile.contactInfo}
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleRedeemCode} className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={redeemCodeInput}
                    onChange={(e) => setRedeemCodeInput(e.target.value)}
                    placeholder="PPG-XXXX-XXXX"
                    className="pl-9 uppercase font-mono text-xs bg-white rounded-xl"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={redeeming || !redeemCodeInput.trim()}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white border-0 text-xs font-semibold px-4"
                >
                  {redeeming ? <Loader2 className="w-4 h-4 animate-spin" /> : language === "zh" ? "兑换解锁" : "Redeem"}
                </Button>
              </form>
            </div>

            {/* Demo fallback for testing */}
            <div className="text-center pt-1">
              <button
                type="button"
                disabled={acquiring}
                onClick={handleSandboxUnlock}
                className="text-[11px] text-gray-400 hover:text-purple-600 underline transition"
              >
                {language === "zh"
                  ? "（开发测试模式：跳过支付直接体验解锁）"
                  : "(Demo mode: unlock without payment)"}
              </button>
            </div>
          </div>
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
                  setIsMobilePanelCollapsed(true);
                  setActiveNavDest(navTarget);
                  setSelectedSpot(null);
                  setNavTarget(null);
                }
              }}
              className="flex items-center gap-3 p-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-md transition text-left"
            >
              <span className="text-xl">🧭</span>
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

            <p className="text-[11px] text-gray-400 pt-1">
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
                className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 hover:border-purple-300 hover:bg-purple-50/50 transition text-left"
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
