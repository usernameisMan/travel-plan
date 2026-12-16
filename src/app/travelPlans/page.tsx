"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { RoutePreviewDialog } from "@/components/RoutePreviewDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/plural";
import {
  CheckCircle2,
  Compass,
  Eye,
  Heart,
  KeyRound,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Star,
  Ticket,
  X,
} from "lucide-react";

interface RouteCard {
  id: number;
  name: string;
  description: string;
  coverImgUrl?: string | null;
  isCodeGated: boolean;
  days: number;
  places: number;
  previewCoords?: Array<[number, number]>;
  coarseCenter?: [number, number] | null;
  views: number;
  favoritesCount: number;
  redeemedCount: number;
  reviewCount: number;
  avgRating: number;
  creatorContact?: string;
  isFavorited: boolean;
  isPurchased: boolean;
  isOwner: boolean;
}

type Tab = "discover" | "favorites" | "redeemed";
type AccessFilter = "all" | "free" | "code_gated";
type SortBy = "newest" | "popular" | "most_redeemed";

function getStaticMapCoverUrl(
  coords?: Array<[number, number]>,
  isLocked = false,
  coarseCenter?: [number, number] | null
): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  // Locked routes: NEVER draw any pins — only show a coarse city backdrop (heavily blurred)
  if (isLocked) {
    if (!coarseCenter) return null;
    return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${coarseCenter[0].toFixed(1)},${coarseCenter[1].toFixed(1)},10,0/600x260@2x?access_token=${token}`;
  }
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const valid = coords.slice(0, 8);
  const pins = valid
    .map(([lng, lat], idx) => `pin-s-${idx + 1}+7C3AED(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  const viewport =
    valid.length === 1
      ? `${valid[0][0].toFixed(5)},${valid[0][1].toFixed(5)},12,0`
      : "auto";
  const padding = valid.length > 1 ? "&padding=44" : "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/${viewport}/600x260@2x?access_token=${token}${padding}`;
}

export default function RoutesPage() {
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [activeTab, setActiveTab] = useState<Tab>("discover");
  const [routes, setRoutes] = useState<RouteCard[]>([]);
  const [favorites, setFavorites] = useState<RouteCard[]>([]);
  const [redeemed, setRedeemed] = useState<RouteCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});
  const [previewRoute, setPreviewRoute] = useState<RouteCard | null>(null);

  const ensureOptionalToken = useCallback(async () => {
    if (!isAuthenticated || useAuthStore.getState().token) return;
    try {
      useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
    } catch {
      // non-fatal for public browsing
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  // Only the latest request may update the list; slower earlier ones are dropped
  const requestIdRef = useRef(0);
  const hasFetchedRoutesRef = useRef(false);

  const fetchRoutes = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      await ensureOptionalToken();
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (accessFilter !== "all") params.set("price", accessFilter);
      if (sortBy !== "newest") params.set("sort", sortBy);
      const res = await http.get<{ data?: RouteCard[] }>(`/api/marketplace?${params.toString()}`, {
        requiresAuth: false,
        optionalAuth: true,
      });
      if (requestId !== requestIdRef.current) return;
      setRoutes(Array.isArray(res?.data) ? res.data : []);
    } catch (error) {
      console.error("Failed to fetch routes:", error);
      if (requestId !== requestIdRef.current) return;
      setError(getLoadErrorKind(error));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [searchQuery, accessFilter, sortBy, ensureOptionalToken]);

  const fetchLibrary = useCallback(async () => {
    if (!isAuthenticated) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      await ensureOptionalToken();
      const res = await http.get<{ data?: { favorites?: RouteCard[]; purchases?: RouteCard[] } }>(
        "/api/marketplace/my/library"
      );
      setFavorites(res?.data?.favorites || []);
      setRedeemed(res?.data?.purchases || []);
    } catch (error) {
      console.error("Failed to load library:", error);
      if (requestId === requestIdRef.current) setError(getLoadErrorKind(error));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [isAuthenticated, ensureOptionalToken]);

  useEffect(() => {
    // Wait for the session, or signed-in users load the list twice
    if (authLoading) return;
    if (activeTab === "discover") {
      // Debounce typing and filters, not the first load
      const delay = hasFetchedRoutesRef.current ? 250 : 0;
      const timer = setTimeout(() => {
        hasFetchedRoutesRef.current = true;
        fetchRoutes();
      }, delay);
      return () => clearTimeout(timer);
    }
    fetchLibrary();
  }, [authLoading, activeTab, fetchRoutes, fetchLibrary]);

  const handleToggleFavorite = async (route: RouteCard) => {
    if (!isAuthenticated) {
      toast.info(isZh ? "请先登录后收藏路线" : "Please log in to save routes");
      return;
    }
    try {
      await ensureOptionalToken();
      const endpoint = `/api/marketplace/${route.id}/favorite`;
      const res = route.isFavorited
        ? await http.delete<{ data?: Partial<RouteCard> }>(endpoint)
        : await http.post<{ data?: Partial<RouteCard> }>(endpoint);
      const isFavorited = Boolean(res?.data?.isFavorited);
      const favoritesCount = res?.data?.favoritesCount ?? route.favoritesCount;
      const updateList = (list: RouteCard[]) =>
        list.map((r) => (r.id === route.id ? { ...r, isFavorited, favoritesCount } : r));
      setRoutes(updateList);
      setFavorites((prev) => (isFavorited ? updateList(prev) : prev.filter((r) => r.id !== route.id)));
      setRedeemed(updateList);
      toast.success(
        isFavorited ? (isZh ? "已加入收藏" : "Added to favorites") : isZh ? "已取消收藏" : "Removed from favorites"
      );
    } catch {
      toast.error(isZh ? "操作失败" : "Action failed");
    }
  };

  const displayedList = activeTab === "discover" ? routes : activeTab === "favorites" ? favorites : redeemed;
  const tabs: Array<{ id: Tab; label: string; icon: typeof Compass }> = [
    { id: "discover", label: isZh ? "发现路线" : "Discover", icon: Compass },
    ...(isAuthenticated
      ? [
          { id: "favorites" as const, label: isZh ? "我的收藏" : "Favorites", icon: Heart },
          { id: "redeemed" as const, label: isZh ? "已兑换" : "Redeemed", icon: Ticket },
        ]
      : []),
  ];
  const filters: Array<{ id: AccessFilter; label: string }> = [
    { id: "all", label: isZh ? "全部" : "All" },
    { id: "free", label: isZh ? "免费" : "Free" },
    { id: "code_gated", label: isZh ? "凭码解锁" : "Code-Gated" },
  ];
  const emptyTitle =
    activeTab === "discover"
      ? isZh
        ? "没有找到路线"
        : "No routes found"
      : activeTab === "favorites"
      ? isZh
        ? "还没有收藏的路线"
        : "No favorites yet"
      : isZh
      ? "还没有兑换过路线"
      : "No redeemed routes yet";

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="bg-white border-b border-brand-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
                {isZh ? "精选路线" : "Routes"}
              </h1>
              <p className="text-sm sm:text-base text-gray-600 mt-1.5 max-w-2xl">
                {isZh
                  ? "免费路线可直接查看；凭码解锁的路线可先看评价，再联系创作者获取分享码。"
                  : "Open free routes right away. For code-gated ones, read the reviews and contact the creator for a code."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/redeem">
                <Button variant="outline" className="rounded-xl h-11 px-5 font-semibold bg-white border-brand-200 text-brand-700">
                  <KeyRound className="w-4 h-4 mr-1.5" />
                  {isZh ? "我有兑换码" : "I have a code"}
                </Button>
              </Link>
              <Link href={isAuthenticated ? "/packets" : "/createTravelPlan"}>
                <Button className="bg-brand-600 hover:bg-brand-700 text-white rounded-xl border-0 h-11 px-5 font-semibold">
                  <Plus className="w-4 h-4 mr-1.5" />
                  {isZh ? "分享我的路线" : "Share my route"}
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl w-fit">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 h-11 md:h-9 rounded-lg text-sm font-semibold transition-colors",
                      activeTab === tab.id ? "bg-white text-brand-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === "discover" && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-64 min-w-[200px]">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label={isZh ? "搜索路线" : "Search routes"}
                    placeholder={isZh ? "搜索城市或关键词" : "Search city or keyword"}
                    className="pl-9 pr-8 bg-white border-gray-300 rounded-xl h-11 md:h-10"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label={isZh ? "清空搜索" : "Clear search"}
                      className="absolute right-0 top-1/2 -translate-y-1/2 p-3 text-gray-500 hover:text-gray-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center bg-gray-100 rounded-xl p-1 text-xs font-medium">
                  {filters.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={accessFilter === filter.id}
                      onClick={() => setAccessFilter(filter.id)}
                      className={cn(
                        "px-3 h-11 md:h-8 rounded-lg transition-colors",
                        accessFilter === filter.id ? "bg-white text-brand-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
                      )}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>

                <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortBy)}>
                  <SelectTrigger className="w-32 h-10 bg-white border-gray-300 rounded-xl text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">{isZh ? "最新发布" : "Newest"}</SelectItem>
                    <SelectItem value="popular">{isZh ? "人气最高" : "Popular"}</SelectItem>
                    <SelectItem value="most_redeemed">{isZh ? "兑换最多" : "Most redeemed"}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="rounded-2xl bg-white border border-brand-100 overflow-hidden animate-pulse">
                <div className="h-40 bg-brand-100/60" />
                <div className="p-4 space-y-3">
                  <div className="h-5 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-full" />
                  <div className="h-3 bg-gray-100 rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <LoadError
            kind={error === "notFound" ? "failed" : error}
            onRetry={activeTab === "discover" ? fetchRoutes : fetchLibrary}
            className="h-auto py-6"
          />
        ) : displayedList.length === 0 ? (
          <div className="text-center px-4 py-16 bg-white rounded-3xl border border-brand-100">
            <MapPin className="w-10 h-10 text-brand-600 mx-auto" />
            <h2 className="text-xl font-bold text-gray-800 mt-4">{emptyTitle}</h2>
            <p className="text-sm text-gray-500 mt-2 max-w-md mx-auto">
              {activeTab === "redeemed"
                ? isZh
                  ? "拿到创作者的分享码后，在兑换页输入即可解锁。"
                  : "Enter a creator's code on the redeem page to unlock a route."
                : isZh
                ? "换个筛选条件，或者把你自己的行程分享出来。"
                : "Try another filter, or share a plan of your own."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {displayedList.map((route) => {
              const isLocked = route.isCodeGated && !route.isPurchased && !route.isOwner;
              const coverUrl =
                route.coverImgUrl?.trim() ||
                getStaticMapCoverUrl(route.previewCoords, isLocked, route.coarseCenter);

              return (
                <Card
                  key={route.id}
                  className="group relative h-full overflow-hidden bg-white rounded-2xl border border-brand-100 shadow-none hover:border-brand-300 hover:shadow-lg transition-shadow duration-200 flex flex-col"
                >
                  <div className="relative h-40 w-full overflow-hidden bg-brand-950">
                    {coverUrl && !failedCovers[route.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverUrl}
                        alt=""
                        className={cn(
                          "w-full h-full object-cover transition-transform duration-300",
                          isLocked ? "blur-md scale-110 brightness-50" : "group-hover:scale-[1.03]"
                        )}
                        loading="lazy"
                        onError={() => setFailedCovers((prev) => ({ ...prev, [route.id]: true }))}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <MapPin className="h-8 w-8 text-white/70" />
                      </div>
                    )}
                    {isLocked && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Lock className="w-8 h-8 text-white/90" />
                      </div>
                    )}

                    <span
                      className={cn(
                        "absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-white text-xs font-bold",
                        route.isCodeGated ? "bg-brand-700" : "bg-emerald-700"
                      )}
                    >
                      {route.isCodeGated ? (isZh ? "凭码解锁" : "Code-Gated") : isZh ? "免费" : "Free"}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(route)}
                      className="absolute top-2 right-2 z-20 w-11 h-11 md:w-9 md:h-9 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center transition active:scale-90"
                      aria-label={isZh ? "收藏" : "Favorite"}
                      aria-pressed={route.isFavorited}
                    >
                      <Heart
                        className={cn("w-4 h-4", route.isFavorited ? "fill-pink-500 text-pink-500" : "text-gray-500")}
                      />
                    </button>

                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-[11px] font-semibold">
                      <span className="px-2 py-0.5 rounded-full bg-black/60">
                        {isZh ? `${route.days} 天 · ${route.places} 站` : `${route.days}d · ${plural(route.places, "stop")}`}
                      </span>
                      {(route.isOwner || (route.isCodeGated && route.isPurchased)) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          {route.isOwner ? (isZh ? "我的" : "Mine") : isZh ? "已解锁" : "Unlocked"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex flex-col flex-1">
                    <h2 className="text-base font-bold text-gray-900 line-clamp-1">
                      {isLocked ? (
                        // The ::after overlay makes the whole card clickable while inner buttons stay usable
                        <button
                          type="button"
                          onClick={() => setPreviewRoute(route)}
                          className="text-left group-hover:text-brand-600 after:absolute after:inset-0 after:z-10"
                        >
                          {route.name}
                        </button>
                      ) : (
                        <Link
                          href={`/travelPlans/${route.id}`}
                          className="group-hover:text-brand-600 after:absolute after:inset-0 after:z-10"
                        >
                          {route.name}
                        </Link>
                      )}
                    </h2>
                    {route.description && (
                      <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed">{route.description}</p>
                    )}
                    {route.creatorContact && (
                      <p className="relative z-20 flex items-center gap-1.5 text-xs text-brand-800 mt-2.5 w-fit max-w-full">
                        <MessageCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate select-all" title={route.creatorContact}>
                          {route.creatorContact}
                        </span>
                      </p>
                    )}

                    <div className="mt-auto pt-3">
                      <div className="flex items-center justify-between text-xs text-gray-500 pt-2.5 border-t border-gray-100">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1" title={isZh ? "浏览" : "Views"}>
                            <Eye className="w-3.5 h-3.5" />
                            {route.views}
                          </span>
                          {route.isCodeGated && (
                            <span className="inline-flex items-center gap-1">
                              <Ticket className="w-3.5 h-3.5" />
                              {isZh ? `${route.redeemedCount} 人兑换` : `${route.redeemedCount} redeemed`}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewRoute(route)}
                          className="tap-area relative z-20 inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                          {route.reviewCount > 0
                            ? isZh
                              ? `${route.avgRating.toFixed(1)} · ${route.reviewCount} 条评价`
                              : `${route.avgRating.toFixed(1)} (${route.reviewCount})`
                            : isZh
                            ? "查看评价"
                            : "Reviews"}
                        </button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <RoutePreviewDialog
        route={
          previewRoute && {
            ...previewRoute,
            isLocked: previewRoute.isCodeGated && !previewRoute.isPurchased && !previewRoute.isOwner,
          }
        }
        onClose={() => setPreviewRoute(null)}
      />
    </div>
  );
}
