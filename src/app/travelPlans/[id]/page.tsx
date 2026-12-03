"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import mapboxgl from "mapbox-gl";
import MapboxMap from "@/components/mapbox";
import { useMapStore } from "@/app/store/mapStore";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { http } from "@/lib/http";
import { toast } from "@/components/ui/toaster";
import { SpotDetailCard, SpotDetailData } from "@/components/SpotDetailCard";
import { parseMarkerDescription, hasRichGuideMeta } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { getAvailableMapApps, openInMapApp } from "@/lib/mapUtils";
import { downloadItineraryMarkdown } from "@/lib/exportItinerary";
import { DAY_COLORS } from "@/components/traveTracks";
import { Button } from "@/components/ui/button";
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
} from "lucide-react";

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

export default function MarketplaceGuideDetailPage() {
  const params = useParams();
  const router = useRouter();
  const guideId = params?.id as string;

  const { isAuthenticated, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const [guide, setGuide] = useState<MarketGuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [selectedSpot, setSelectedSpot] = useState<SpotDetailData | null>(null);
  const [acquiring, setAcquiring] = useState(false);
  const [cloning, setCloning] = useState(false);
  const markersRef = useRef<mapboxgl.Marker[]>([]);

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

  useEffect(() => {
    fetchGuide();
  }, [fetchGuide]);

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

  const renderDayOnMap = useCallback(() => {
    if (!mapInstance || !guide) return;
    clearMarkers();

    const day = guide.itineraryDays[selectedDay];
    if (!day) return;

    const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];
    const bounds = new mapboxgl.LngLatBounds();
    let hasValid = false;

    day.markers.forEach((m, idx) => {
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

      const iconWrap = document.createElement("div");
      iconWrap.style.position = "relative";
      iconWrap.style.width = "44px";
      iconWrap.style.height = "44px";
      iconWrap.style.filter = "drop-shadow(0 3px 6px rgba(0,0,0,0.3))";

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
  }, [mapInstance, guide, selectedDay, clearMarkers]);

  useEffect(() => {
    renderDayOnMap();
  }, [renderDayOnMap]);

  useEffect(() => {
    return () => clearMarkers();
  }, [clearMarkers]);

  const handleToggleFavorite = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      loginWithRedirect();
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
      loginWithRedirect();
      return;
    }
    setAcquiring(true);
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/acquire`, {});
      toast.success(
        language === "zh"
          ? "已成功解锁完整攻略！全部地点与避坑贴士已开放"
          : "Full guide unlocked!"
      );
      await fetchGuide();
    } catch {
      toast.error(language === "zh" ? "解锁失败，请重试" : "Failed to unlock guide");
    } finally {
      setAcquiring(false);
    }
  };

  const handleClone = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      loginWithRedirect();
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
  const dayColor = DAY_COLORS[selectedDay % DAY_COLORS.length];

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
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-400">
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3 h-3" /> {guide.views}
              </span>
              <span className="inline-flex items-center gap-1">
                <Heart className="w-3 h-3" /> {guide.favoritesCount}
              </span>
              <span>
                {guide.itineraryDays.length} {language === "zh" ? "天" : "days"} · {guide.totalStops}{" "}
                {language === "zh" ? "个地点" : "stops"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleToggleFavorite}
            className="h-9 px-3 rounded-xl"
          >
            <Heart
              className={cn(
                "w-4 h-4 sm:mr-1.5",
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

          {guide.unlocked ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  downloadItineraryMarkdown(guide.name, guide.description, guide.itineraryDays, language);
                  toast.success(language === "zh" ? "已导出 Markdown 行程单" : "Exported (.md)");
                }}
                className="h-9 px-3 rounded-xl"
              >
                <Download className="w-4 h-4 sm:mr-1.5" />
                <span className="hidden md:inline text-xs">
                  {language === "zh" ? "导出" : "Export"}
                </span>
              </Button>
              <Button
                size="sm"
                disabled={cloning}
                onClick={handleClone}
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 shadow-sm"
              >
                {cloning ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <BookmarkPlus className="w-4 h-4 mr-1.5" />
                )}
                <span className="text-xs font-semibold">
                  {language === "zh" ? "克隆到我的行程" : "Clone to My Trips"}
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
                  : `Unlock Full Guide (¥${guide.price})`}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar */}
        <div className="w-full md:w-[400px] h-1/2 md:h-full bg-white border-r border-gray-200 flex flex-col overflow-hidden">
          {guide.description && (
            <div className="px-4 py-3 bg-purple-50/50 border-b border-purple-100 text-xs text-gray-600 leading-relaxed">
              {guide.description}
            </div>
          )}

          {/* Day Tabs */}
          <div className="flex items-center gap-1.5 px-3 py-2.5 border-b border-gray-100 overflow-x-auto flex-shrink-0">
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
                {d.name || (language === "zh" ? `第${idx + 1}天` : `Day ${idx + 1}`)}
              </button>
            ))}
          </div>

          {/* Stops List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {!guide.unlocked && (
              <div className="rounded-2xl bg-gradient-to-br from-amber-50 via-pink-50 to-purple-50 border border-amber-200 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  {language === "zh"
                    ? `免费试看前 2 站 · 还有 ${guide.lockedStops} 站待解锁`
                    : `Free preview · ${guide.lockedStops} more stops locked`}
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
                  {language === "zh"
                    ? `立即解锁全部 ${guide.totalStops} 个地点（测试通道直通）`
                    : `Unlock All ${guide.totalStops} Stops`}
                </Button>
              </div>
            )}

            {currentDay?.markers.map((m, idx) => {
              if (m.locked) {
                return (
                  <div
                    key={m.id}
                    onClick={handleUnlock}
                    className="cursor-pointer rounded-xl border border-dashed border-amber-300 bg-amber-50/40 p-3 flex items-center gap-3 hover:bg-amber-50 transition"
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
                <div
                  key={m.id}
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
                  className="cursor-pointer rounded-xl border border-gray-100 hover:border-purple-300 hover:shadow-md bg-white p-3 transition"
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
                        <span className="text-[10px] font-medium text-purple-700 bg-purple-50 rounded-full px-2 py-0.5 flex-shrink-0">
                          {getMarkerLabel(m.type, language)}
                        </span>
                      </div>
                      {meta.summary && (
                        <p className="text-xs text-gray-500 line-clamp-2 mt-1">{meta.summary}</p>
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
              );
            })}

            {guide.unlocked && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-600 pt-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {language === "zh" ? "已展示全部完整攻略内容" : "Showing complete guide"}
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
          <SpotDetailCard
            spot={selectedSpot}
            onClose={() => setSelectedSpot(null)}
            onNavigate={(spot) => {
              const apps = getAvailableMapApps();
              const preferred = apps.find((a) => a.name === "高德地图") || apps[0];
              if (preferred) {
                openInMapApp(preferred, { lng: spot.lng, lat: spot.lat, title: spot.title });
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
