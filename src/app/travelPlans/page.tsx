"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  Search,
  MapPin,
  Heart,
  Eye,
  Sparkles,
  ShoppingBag,
  Compass,
  Plus,
  X,
  CheckCircle2,
} from "lucide-react";

interface MarketplaceGuide {
  id: number;
  name: string;
  description: string;
  coverImgUrl?: string | null;
  price: number;
  isPaid: boolean;
  currencyCode: string;
  days: number;
  places: number;
  previewCoords?: Array<[number, number]>;
  views: number;
  favoritesCount: number;
  salesCount: number;
  isFavorited: boolean;
  isPurchased: boolean;
  isOwner: boolean;
  createdAt: string;
}

function getStaticMapCoverUrl(
  coords?: Array<[number, number]>,
  isLockedPaid = false
): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token || !Array.isArray(coords) || coords.length === 0) return null;
  const valid = coords.slice(0, isLockedPaid ? 2 : 8);
  const pinColor = isLockedPaid ? "F59E0B" : "7C3AED";
  const pins = valid
    .map(([lng, lat], idx) => `pin-s-${idx + 1}+${pinColor}(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  const viewport =
    valid.length === 1
      ? `${valid[0][0].toFixed(5)},${valid[0][1].toFixed(5)},${isLockedPaid ? 11 : 12},0`
      : "auto";
  const padding = valid.length > 1 ? "&padding=44" : "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/${viewport}/600x260@2x?access_token=${token}${padding}`;
}

export default function MarketplacePage() {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();

  const [activeTab, setActiveTab] = useState<"discover" | "favorites" | "purchases">("discover");
  const [guides, setGuides] = useState<MarketplaceGuide[]>([]);
  const [favorites, setFavorites] = useState<MarketplaceGuide[]>([]);
  const [purchases, setPurchases] = useState<MarketplaceGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState<"all" | "free" | "paid">("all");
  const [sortBy, setSortBy] = useState<"newest" | "popular" | "price_asc" | "price_desc">("newest");
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});

  const ensureOptionalToken = useCallback(async () => {
    if (!isAuthenticated) return;
    let token = useAuthStore.getState().token;
    if (!token) {
      try {
        token = await getAccessTokenSilently({ cacheMode: "on" });
        useAuthStore.getState().setToken(token);
      } catch {
        // non-fatal for public browsing
      }
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  const fetchMarketplace = useCallback(async () => {
    setLoading(true);
    try {
      await ensureOptionalToken();
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (priceFilter !== "all") params.set("price", priceFilter);
      if (sortBy !== "newest") params.set("sort", sortBy);

      const res = (await http.get(`/api/marketplace?${params.toString()}`, {
        requiresAuth: false,
        optionalAuth: true,
      })) as any;
      setGuides(Array.isArray(res?.data) ? res.data : []);
    } catch (error) {
      console.error("Failed to fetch marketplace:", error);
      toast.error(language === "zh" ? "加载攻略市场失败，请重试" : "Failed to load marketplace");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, priceFilter, sortBy, ensureOptionalToken, language]);

  const fetchLibrary = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      await ensureOptionalToken();
      const res = (await http.get("/api/marketplace/my/library")) as any;
      setFavorites(res?.data?.favorites || []);
      setPurchases(res?.data?.purchases || []);
    } catch (error) {
      console.error("Failed to load library:", error);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, ensureOptionalToken]);

  useEffect(() => {
    if (activeTab === "discover") {
      const timer = setTimeout(() => fetchMarketplace(), 150);
      return () => clearTimeout(timer);
    } else {
      fetchLibrary();
    }
  }, [activeTab, fetchMarketplace, fetchLibrary]);

  const handleToggleFavorite = async (e: React.MouseEvent, guide: MarketplaceGuide) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.info(language === "zh" ? "请先登录后收藏攻略" : "Please log in to favorite guides");
      return;
    }
    try {
      await ensureOptionalToken();
      const res = guide.isFavorited
        ? ((await http.delete(`/api/marketplace/${guide.id}/favorite`)) as any)
        : ((await http.post(`/api/marketplace/${guide.id}/favorite`)) as any);
      const nextFav = Boolean(res?.data?.isFavorited);
      const nextCount = res?.data?.favoritesCount ?? guide.favoritesCount;

      const updateList = (list: MarketplaceGuide[]) =>
        list.map((g) =>
          g.id === guide.id ? { ...g, isFavorited: nextFav, favoritesCount: nextCount } : g
        );
      setGuides(updateList);
      setFavorites((prev) =>
        nextFav ? updateList(prev) : prev.filter((g) => g.id !== guide.id)
      );
      setPurchases(updateList);
      toast.success(
        nextFav
          ? language === "zh"
            ? "已加入收藏"
            : "Added to favorites"
          : language === "zh"
          ? "已取消收藏"
          : "Removed from favorites"
      );
    } catch {
      toast.error(language === "zh" ? "操作失败" : "Action failed");
    }
  };

  const displayedList =
    activeTab === "discover"
      ? guides
      : activeTab === "favorites"
      ? favorites
      : purchases;

  return (
    <div className="w-full min-h-screen pb-16">
      {/* Hero Banner */}
      <div className="bg-gradient-to-br from-purple-600/10 via-pink-500/10 to-sky-500/10 border-b border-purple-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-purple-200 text-purple-700 text-xs font-semibold mb-3 shadow-sm">
                <Sparkles className="w-3.5 h-3.5" />
                {language === "zh" ? "创作者精选地图攻略" : "Creator Travel Guides"}
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
                {language === "zh" ? "攻略市场" : "Guide Marketplace"}
              </h1>
              <p className="text-sm sm:text-base text-gray-600 mt-1.5 max-w-2xl">
                {language === "zh"
                  ? "发现真实旅行者打磨的精细路线，含门票预约、入口交通与避坑贴士，一键克隆到自己的地图行程。"
                  : "Discover detailed map-based guides crafted by real travelers with ticket, entrance, and pro tips."}
              </p>
            </div>
            <Link href={isAuthenticated ? "/packets" : "/createTravelPlan"}>
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white rounded-xl shadow-md border-0 h-11 px-5 font-semibold">
                <Plus className="w-4 h-4 mr-1.5" />
                {language === "zh" ? "发布我的攻略" : "Publish My Guide"}
              </Button>
            </Link>
          </div>

          {/* Tabs + Search & Filter Bar */}
          <div className="mt-6 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-white/80 backdrop-blur p-1 rounded-xl border border-purple-100 w-fit">
              <button
                onClick={() => setActiveTab("discover")}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition",
                  activeTab === "discover"
                    ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <Compass className="w-3.5 h-3.5" />
                {language === "zh" ? "发现攻略" : "Discover"}
              </button>
              {isAuthenticated && (
                <>
                  <button
                    onClick={() => setActiveTab("favorites")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition",
                      activeTab === "favorites"
                        ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {language === "zh" ? "我的收藏" : "Favorites"}
                  </button>
                  <button
                    onClick={() => setActiveTab("purchases")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition",
                      activeTab === "purchases"
                        ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    {language === "zh" ? "已购攻略" : "Purchased"}
                  </button>
                </>
              )}
            </div>

            {activeTab === "discover" && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-64 min-w-[200px]">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={language === "zh" ? "搜索城市、景点或关键词…" : "Search city, spots…"}
                    className="pl-9 pr-8 bg-white/95 border-purple-200 rounded-xl h-10"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center bg-white/90 border border-purple-200 rounded-xl p-0.5 text-xs font-medium">
                  {(["all", "free", "paid"] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPriceFilter(p)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg transition",
                        priceFilter === p
                          ? "bg-purple-600 text-white"
                          : "text-gray-600 hover:text-gray-900"
                      )}
                    >
                      {p === "all"
                        ? language === "zh"
                          ? "全部"
                          : "All"
                        : p === "free"
                        ? language === "zh"
                          ? "免费"
                          : "Free"
                        : language === "zh"
                        ? "付费精选"
                        : "Paid"}
                    </button>
                  ))}
                </div>

                <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                  <SelectTrigger className="w-32 h-10 bg-white/95 border-purple-200 rounded-xl text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">{language === "zh" ? "最新发布" : "Newest"}</SelectItem>
                    <SelectItem value="popular">{language === "zh" ? "人气最高" : "Popular"}</SelectItem>
                    <SelectItem value="price_asc">{language === "zh" ? "价格从低到高" : "Price: Low"}</SelectItem>
                    <SelectItem value="price_desc">{language === "zh" ? "价格从高到低" : "Price: High"}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="rounded-2xl bg-white border border-purple-100 overflow-hidden animate-pulse">
                <div className="h-40 bg-purple-100/60" />
                <div className="p-4 space-y-3">
                  <div className="h-5 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-full" />
                  <div className="h-3 bg-gray-100 rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : displayedList.length === 0 ? (
          <div className="text-center py-20 bg-white/80 backdrop-blur rounded-3xl border border-purple-100 shadow-sm">
            <div className="text-5xl mb-4">🗺️</div>
            <h2 className="text-xl font-bold text-gray-800 mb-2">
              {activeTab === "discover"
                ? language === "zh"
                  ? "市场暂时还没有已上架的攻略"
                  : "No published guides yet"
                : activeTab === "favorites"
                ? language === "zh"
                  ? "还没有收藏的攻略"
                  : "No favorites yet"
                : language === "zh"
                ? "还没有已购攻略"
                : "No purchased guides yet"}
            </h2>
            <p className="text-sm text-gray-500 mb-6 max-w-md mx-auto">
              {language === "zh"
                ? "去「我的旅行计划」里把你精心打磨的行程一键上架，成为第一位创作者！"
                : "Publish your itinerary from My Travel Plans to share or sell it here!"}
            </p>
            <Link href={isAuthenticated ? "/packets" : "/createTravelPlan"}>
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-xl border-0 px-6">
                {language === "zh" ? "去发布第一份攻略" : "Publish Your First Guide"}
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {displayedList.map((guide) => {
              const isLockedPaid = guide.isPaid && !guide.isPurchased;
              const hasCustomCover = Boolean(guide.coverImgUrl && guide.coverImgUrl.trim());
              const coverUrl = hasCustomCover
                ? guide.coverImgUrl!
                : getStaticMapCoverUrl(guide.previewCoords, isLockedPaid);
              const hiddenStopsCount = Math.max(0, guide.places - 2);
              return (
                <Link key={guide.id} href={`/travelPlans/${guide.id}`} className="group block">
                  <Card className="h-full overflow-hidden bg-white rounded-2xl border border-purple-100/80 hover:border-purple-300 hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 flex flex-col">
                    {/* Cover */}
                    <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-purple-100 via-pink-50 to-sky-100">
                      {coverUrl && !failedCovers[guide.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrl}
                          alt={guide.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                          onError={() =>
                            setFailedCovers((prev) => ({ ...prev, [guide.id]: true }))
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-lg">
                            <MapPin className="h-6 w-6 text-white" />
                          </div>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />

                      {/* Price / Status Badge */}
                      <div className="absolute top-2.5 left-2.5">
                        {guide.isPaid ? (
                          <span className="px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500 to-pink-500 text-white text-xs font-bold shadow">
                            ¥{guide.price.toFixed(guide.price % 1 === 0 ? 0 : 2)}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/95 text-white text-xs font-bold shadow">
                            {language === "zh" ? "免费" : "FREE"}
                          </span>
                        )}
                      </div>

                      {/* Favorite Button */}
                      <button
                        onClick={(e) => handleToggleFavorite(e, guide)}
                        className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center transition active:scale-90"
                        aria-label="Favorite"
                      >
                        <Heart
                          className={cn(
                            "w-4 h-4 transition",
                            guide.isFavorited ? "fill-pink-500 text-pink-500" : "text-gray-500"
                          )}
                        />
                      </button>

                      {/* Bottom overlay stats */}
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-[11px] font-semibold">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-sm">
                            {guide.days} {language === "zh" ? "天" : "d"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-sm">
                            {guide.places} {language === "zh" ? "站" : "stops"}
                          </span>
                        </div>
                        {guide.isPurchased && guide.isPaid ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/90 text-white">
                            <CheckCircle2 className="w-3 h-3" />
                            {guide.isOwner
                              ? language === "zh"
                                ? "我的"
                                : "Mine"
                              : language === "zh"
                              ? "已解锁"
                              : "Unlocked"}
                          </span>
                        ) : isLockedPaid && hiddenStopsCount > 0 && !hasCustomCover ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/90 backdrop-blur-sm text-white">
                            🔒 {language === "zh" ? `+${hiddenStopsCount}站待解锁` : `+${hiddenStopsCount} locked`}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <CardHeader className="pb-2 pt-3.5">
                      <CardTitle className="text-base font-bold text-gray-900 line-clamp-1 group-hover:text-purple-600 transition-colors">
                        {guide.name}
                      </CardTitle>
                      <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed min-h-[2.25rem]">
                        {guide.description ||
                          (language === "zh" ? "精心规划的地图旅行攻略" : "Carefully crafted map guide")}
                      </p>
                    </CardHeader>

                    <CardContent className="pt-0 pb-3.5 mt-auto">
                      <div className="flex items-center justify-between text-[11px] text-gray-400 pt-2.5 border-t border-gray-100">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            {guide.views}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5" />
                            {guide.favoritesCount}
                          </span>
                        </div>
                        <span className="text-purple-600 font-semibold group-hover:translate-x-0.5 transition-transform">
                          {language === "zh" ? "查看详情 →" : "View →"}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
