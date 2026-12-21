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
import { JournalButton, Washi, journalButtonClass } from "@/components/journal";
import { useToggleFavorite } from "@/lib/useToggleFavorite";
import { cn } from "@/lib/utils";
import { Compass, Heart, Plus, Search, SlidersHorizontal, Ticket, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Tab = "discover" | "favorites" | "redeemed";
type AccessFilter = "all" | "free" | "code_gated";
type SortBy = "newest" | "popular" | "most_redeemed";
type MarketplacePage = { data?: RouteCardData[]; hasMore?: boolean; nextOffset?: number };

// Discover loads page by page; the next page starts loading once the 5th card from the end scrolls into view
const PAGE_SIZE = 12;
const LOAD_MORE_FROM_END = 5;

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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const nextOffsetRef = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);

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

  const fetchRoutePage = useCallback(
    async (offset: number) => {
      await ensureOptionalToken();
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (accessFilter !== "all") params.set("price", accessFilter);
      if (sortBy !== "newest") params.set("sort", sortBy);
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      const res = await http.get<MarketplacePage>(`/api/marketplace?${params.toString()}`, {
        requiresAuth: false,
        optionalAuth: true,
      });
      const data = Array.isArray(res?.data) ? res.data : [];
      // An older backend ignores limit and returns everything without hasMore: treat that as the last page
      return {
        data,
        hasMore: res?.hasMore === true,
        nextOffset: typeof res?.nextOffset === "number" ? res.nextOffset : offset + data.length,
      };
    },
    [searchQuery, accessFilter, sortBy, ensureOptionalToken]
  );

  const fetchRoutes = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setLoadingMore(false);
    setLoadMoreFailed(false);
    try {
      const page = await fetchRoutePage(0);
      if (requestId !== requestIdRef.current) return;
      setRoutes(page.data);
      setHasMore(page.hasMore);
      nextOffsetRef.current = page.nextOffset;
    } catch (error) {
      console.error("Failed to fetch routes:", error);
      if (requestId !== requestIdRef.current) return;
      setError(getLoadErrorKind(error));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [fetchRoutePage]);

  const loadMoreRoutes = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await fetchRoutePage(nextOffsetRef.current);
      if (requestId !== requestIdRef.current) return;
      setRoutes((prev) => {
        // Routes can shift between pages while reading; never show the same one twice
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...page.data.filter((r) => !seen.has(r.id))];
      });
      setHasMore(page.hasMore);
      nextOffsetRef.current = page.nextOffset;
    } catch (error) {
      console.error("Failed to load more routes:", error);
      if (requestId === requestIdRef.current) setLoadMoreFailed(true);
    } finally {
      if (requestId === requestIdRef.current) setLoadingMore(false);
    }
  }, [fetchRoutePage]);

  // Watch the 5th card from the end: once it is on screen, fetch the next page
  useEffect(() => {
    if (activeTab !== "discover" || loading || error || !hasMore || loadingMore || loadMoreFailed) return;
    const cards = gridRef.current?.children;
    if (!cards || cards.length === 0) return;
    const target = cards[Math.max(0, cards.length - LOAD_MORE_FROM_END)];
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        loadMoreRoutes();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab, loading, error, hasMore, loadingMore, loadMoreFailed, routes.length, loadMoreRoutes]);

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
    { id: "code_gated", label: isZh ? "凭码解锁" : "Code-gated" },
  ];
  const sorts: Array<{ id: SortBy; label: string }> = [
    { id: "newest", label: isZh ? "最新发布" : "Newest" },
    { id: "popular", label: isZh ? "人气最高" : "Popular" },
    { id: "most_redeemed", label: isZh ? "兑换最多" : "Most redeemed" },
  ];
  const activeFilterCount = Number(accessFilter !== "all") + Number(sortBy !== "newest");
  const hasConditions = Boolean(searchQuery.trim()) || activeFilterCount > 0;
  // Read back what was searched, so an empty result explains itself
  const conditionText = [
    searchQuery.trim() && (isZh ? `「${searchQuery.trim()}」` : `"${searchQuery.trim()}"`),
    accessFilter !== "all" && filters.find((f) => f.id === accessFilter)?.label,
    sortBy !== "newest" && sorts.find((o) => o.id === sortBy)?.label,
  ]
    .filter(Boolean)
    .join(" · ");
  const clearConditions = () => {
    setSearchQuery("");
    setAccessFilter("all");
    setSortBy("newest");
  };

  // Dashed chips (.j-chip); on phones they stretch to a 44px row
  const accessSegment = (
    <div role="group" aria-label={isZh ? "路线类型" : "Route type"} className="flex items-center gap-2">
      {filters.map((filter) => (
        <button
          key={filter.id}
          type="button"
          aria-pressed={accessFilter === filter.id}
          onClick={() => setAccessFilter(filter.id)}
          className="j-chip flex-1 justify-center min-h-11 sm:flex-none sm:min-h-10"
        >
          {filter.label}
        </button>
      ))}
    </div>
  );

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
    <div className="j-mat w-full min-h-screen pb-16">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[34px] sm:text-[44px] leading-[1.25] text-ink text-balance">
              {isZh ? "精选路线" : "Routes"}
            </h1>
            {/* One short line on phones; the full explanation where there is room */}
            <p className="sm:hidden text-sm text-ink-soft mt-1">
              {isZh ? "免费路线直接看；凭码路线兑换分享码后看。" : "Free routes open now; code-gated ones after a code."}
            </p>
            <p className="hidden sm:block text-[15.5px] leading-relaxed text-ink-soft mt-2 max-w-2xl">
              {isZh
                ? "免费路线可直接查看；凭码解锁的路线可先看评价，再联系创作者获取分享码。"
                : "Open free routes right away. For code-gated ones, read the reviews and contact the creator for a code."}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex gap-2.5">
            <RedeemCodeButton onRedeemed={activeTab === "discover" ? fetchRoutes : fetchLibrary} className="px-3 sm:px-4" />
            {/* Readers come here to find routes: sharing your own is the secondary action */}
            <Link href={isAuthenticated ? "/packets" : "/createTravelPlan"} className={journalButtonClass("ghost", "md", "px-3 sm:px-4")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {isZh ? "分享我的路线" : "Share my route"}
            </Link>
          </div>
        </div>

        <div className="mt-4 sm:mt-7 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className="j-chip flex-1 justify-center min-h-11 font-semibold lg:flex-none"
                >
                  <Icon className={cn("h-3.5 w-3.5", activeTab === tab.id ? "text-peach-deep" : "text-ink-muted")} aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "discover" && (
            <div className="flex items-center gap-2 sm:flex-wrap">
              <div className="relative flex-1 sm:w-72 sm:flex-none min-w-0">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={isZh ? "搜索路线" : "Search routes"}
                  placeholder={isZh ? "搜索城市、关键词或创作者" : "City, keyword or creator"}
                  className="j-field h-11 pl-10 pr-10 text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={isZh ? "清空搜索" : "Clear search"}
                    className="absolute right-0 top-1/2 -translate-y-1/2 p-3 text-ink-muted hover:text-ink"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Phones: type and order live behind one button */}
              <JournalButton
                variant="paper"
                onClick={() => setFiltersOpen(true)}
                className="sm:hidden px-3 flex-shrink-0"
                aria-label={isZh ? `筛选${activeFilterCount ? `（已选 ${activeFilterCount} 项）` : ""}` : `Filters${activeFilterCount ? ` (${activeFilterCount} on)` : ""}`}
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                {isZh ? "筛选" : "Filters"}
                {activeFilterCount > 0 && (
                  <span aria-hidden="true" className="min-w-5 h-5 px-1.5 rounded-full border-[1.5px] border-ink bg-butter/60 font-round text-xs font-semibold text-ink inline-flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </JournalButton>

              <div className="hidden sm:flex items-center gap-2">
                {accessSegment}
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  aria-label={isZh ? "排序" : "Sort"}
                  className="j-field h-10 min-h-10 w-auto pl-3 pr-8 text-sm cursor-pointer"
                >
                  {sorts.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-10 sm:pt-12">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10" role="status" aria-label={isZh ? "加载中" : "Loading"}>
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="j-paper p-3 pb-4 animate-pulse" aria-hidden="true">
                <div className="aspect-[600/260] rounded-cover bg-mint/15" />
                <div className="px-1 pt-4 space-y-3">
                  <div className="h-5 rounded-sm border-[1.5px] border-dashed border-ink/15 w-3/4" />
                  <div className="h-3 rounded-sm bg-ink/5 w-full" />
                  <div className="h-3 rounded-sm bg-ink/5 w-2/3" />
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
          <div className="j-paper relative mx-auto max-w-xl text-center px-5 pt-12 pb-10 sm:px-10">
            <Washi pattern="stripe" className="-top-3.5 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
            <svg viewBox="0 0 64 64" className="mx-auto h-14 w-14 text-mint" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="32" cy="32" r="27" />
              <path d="M32 16c-6.6 0-11 4.6-11 10.4 0 7.8 11 17.6 11 17.6s11-9.8 11-17.6C43 20.6 38.6 16 32 16z" />
              <circle cx="32" cy="26.5" r="3.4" fill="currentColor" stroke="none" />
            </svg>
            <h2 className="font-display text-[26px] leading-snug text-ink mt-4">{emptyTitle}</h2>
            {activeTab === "discover" && hasConditions && (
              <p className="text-sm font-medium text-ink mt-2 break-words">
                {isZh ? `当前条件：${conditionText}` : `Current filters: ${conditionText}`}
              </p>
            )}
            <p className="text-sm text-ink-soft mt-2 max-w-md mx-auto">
              {activeTab === "redeemed"
                ? isZh
                  ? "拿到创作者的分享码后，点上方「兑换分享码」即可解锁。"
                  : "Press Redeem a code above and enter a creator's code to unlock a route."
                : activeTab === "discover" && hasConditions
                ? isZh
                  ? "换个关键词，或者清除条件看全部路线。"
                  : "Try other words, or clear the filters to see every route."
                : isZh
                ? "换个筛选条件，或者把你自己的路线分享出来。"
                : "Try another filter, or share a route of your own."}
            </p>
            {activeTab === "discover" && hasConditions && (
              <JournalButton variant="primary" onClick={clearConditions} className="mt-6">
                {isZh ? "清除筛选" : "Clear filters"}
              </JournalButton>
            )}
          </div>
        ) : (
          // Postcards rise in, in reading order, as the list lands; switching tabs lists the new set the same way
          <>
            <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10 lg:gap-x-8 stagger-in">
              {displayedList.map((route) => (
                <RouteCard
                  key={route.id}
                  route={route}
                  onToggleFavorite={handleToggleFavorite}
                  onPreview={setPreviewRoute}
                />
              ))}
            </div>
            {activeTab === "discover" && (
              <div className="mt-10 flex min-h-11 items-center justify-center text-sm text-ink-muted" role="status" aria-live="polite">
                {loadingMore ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full border-2 border-ink/20 border-t-ink animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    {isZh ? "正在加载更多路线…" : "Loading more routes…"}
                  </span>
                ) : loadMoreFailed ? (
                  <span className="inline-flex items-center gap-2">
                    {isZh ? "没加载出来。" : "Couldn't load more."}
                    <button
                      type="button"
                      onClick={loadMoreRoutes}
                      className="tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep"
                    >
                      {isZh ? "重试" : "Retry"}
                    </button>
                  </span>
                ) : !hasMore && routes.length > PAGE_SIZE ? (
                  <span>{isZh ? "没有更多路线了" : "That's every route"}</span>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-[22px] font-normal text-ink">{isZh ? "筛选路线" : "Filter routes"}</DialogTitle>
            <DialogDescription className="sr-only">{isZh ? "按类型和排序筛选" : "Filter by type and order"}</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">{isZh ? "类型" : "Type"}</p>
              {accessSegment}
            </div>
            <div className="space-y-2">
              <p id="sort-label" className="text-sm font-semibold text-ink">{isZh ? "排序" : "Sort"}</p>
              <div role="radiogroup" aria-labelledby="sort-label" className="grid gap-2">
                {sorts.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={sortBy === o.id}
                    onClick={() => setSortBy(o.id)}
                    className={cn(
                      "j-chip min-h-11 w-full justify-start rounded-control",
                      sortBy === o.id && "border-solid border-ink bg-butter/20 font-semibold"
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2.5 pt-1">
              <JournalButton
                variant="paper"
                className="flex-1"
                onClick={() => {
                  setAccessFilter("all");
                  setSortBy("newest");
                }}
              >
                {isZh ? "重置" : "Reset"}
              </JournalButton>
              <JournalButton variant="primary" className="flex-1" onClick={() => setFiltersOpen(false)}>
                {isZh ? "看结果" : "Show routes"}
              </JournalButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
