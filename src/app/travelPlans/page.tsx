"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { RouteCard, isRouteLocked, type RouteCardData } from "@/components/RouteCard";
import { RoutePreviewDialog } from "@/components/RoutePreviewDialog";
import { RedeemCodeButton } from "@/components/RedeemCodeButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToggleFavorite } from "@/lib/useToggleFavorite";
import { cn } from "@/lib/utils";
import { Compass, Heart, MapPin, Plus, Search, Ticket, X } from "lucide-react";

type Tab = "discover" | "favorites" | "redeemed";
type AccessFilter = "all" | "free" | "code_gated";
type SortBy = "newest" | "popular" | "most_redeemed";

export default function RoutesPage() {
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [activeTab, setActiveTab] = useState<Tab>("discover");
  const [routes, setRoutes] = useState<RouteCardData[]>([]);
  const [favorites, setFavorites] = useState<RouteCardData[]>([]);
  const [redeemed, setRedeemed] = useState<RouteCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [previewRoute, setPreviewRoute] = useState<RouteCardData | null>(null);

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
      const res = await http.get<{ data?: RouteCardData[] }>(`/api/marketplace?${params.toString()}`, {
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
      const res = await http.get<{ data?: { favorites?: RouteCardData[]; purchases?: RouteCardData[] } }>(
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

  const handleFavoriteChange = useCallback(
    (routeId: number, next: { isFavorited: boolean; favoritesCount: number }) => {
      const updateList = (list: RouteCardData[]) => list.map((r) => (r.id === routeId ? { ...r, ...next } : r));
      setRoutes(updateList);
      setFavorites((prev) => (next.isFavorited ? updateList(prev) : prev.filter((r) => r.id !== routeId)));
      setRedeemed(updateList);
    },
    []
  );
  const handleToggleFavorite = useToggleFavorite(handleFavoriteChange);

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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
                {isZh ? "精选路线" : "Routes"}
              </h1>
              <p className="hidden sm:block text-base text-gray-600 mt-1.5 max-w-2xl">
                {isZh
                  ? "免费路线可直接查看；凭码解锁的路线可先看评价，再联系创作者获取分享码。"
                  : "Open free routes right away. For code-gated ones, read the reviews and contact the creator for a code."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <RedeemCodeButton onRedeemed={activeTab === "discover" ? fetchRoutes : fetchLibrary} />
              {/* Readers come here to find routes: sharing your own is the secondary action */}
              <Button asChild variant="outline" className="rounded-xl h-11 px-4 font-semibold text-gray-700">
                <Link href={isAuthenticated ? "/packets" : "/createTravelPlan"}>
                  <Plus className="w-4 h-4 mr-1.5" />
                  {isZh ? "分享我的路线" : "Share my route"}
                </Link>
              </Button>
            </div>
          </div>

          <div className="mt-4 sm:mt-6 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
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
                    placeholder={isZh ? "搜索城市、关键词或创作者" : "City, keyword or creator"}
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
                  ? "拿到创作者的分享码后，点上方「兑换分享码」即可解锁。"
                  : "Press Redeem a code above and enter a creator's code to unlock a route."
                : isZh
                ? "换个筛选条件，或者把你自己的行程分享出来。"
                : "Try another filter, or share a plan of your own."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {displayedList.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                onToggleFavorite={handleToggleFavorite}
                onPreview={setPreviewRoute}
              />
            ))}
          </div>
        )}
      </div>

      <RoutePreviewDialog
        route={
          previewRoute && {
            ...previewRoute,
            isLocked: isRouteLocked(previewRoute),
          }
        }
        onClose={() => setPreviewRoute(null)}
      />
    </div>
  );
}
