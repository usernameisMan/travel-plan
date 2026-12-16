"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  KeyRound,
  CreditCard,
  QrCode,
  Loader2,
  Lock,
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
  coarseCenter?: [number, number] | null;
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
  isLockedPaid = false,
  coarseCenter?: [number, number] | null
): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  // For unpaid paid guides: NEVER draw any pins — only show coarse city backdrop (heavily blurred)
  if (isLockedPaid) {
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

export default function MarketplacePage() {
  const router = useRouter();
  const { isAuthenticated, getAccessTokenSilently, loginWithRedirect } = useAuth0();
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

  // Global direct redeem code bar
  const [globalCode, setGlobalCode] = useState("");
  const [globalRedeeming, setGlobalRedeeming] = useState(false);

  // Paywall modal for clicking a locked paid guide card
  const [paywallGuide, setPaywallGuide] = useState<MarketplaceGuide | null>(null);
  const [paywallExtras, setPaywallExtras] = useState<{
    creemEnabled: boolean;
    creatorProfile?: { displayName?: string; paymentQrUrl?: string; paymentNote?: string; contactInfo?: string };
  } | null>(null);
  const [paywallLoading, setPaywallLoading] = useState(false);
  const [modalCode, setModalCode] = useState("");
  const [modalRedeeming, setModalRedeeming] = useState(false);
  const [creemLoading, setCreemLoading] = useState(false);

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

  const handleGlobalRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = globalCode.trim().toUpperCase();
    if (!code) {
      toast.error(language === "zh" ? "请输入兑换码" : "Please enter a redeem code");
      return;
    }
    if (!isAuthenticated) {
      toast.info(language === "zh" ? "请先登录后再兑换攻略" : "Please sign in to redeem");
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
      return;
    }
    setGlobalRedeeming(true);
    try {
      await ensureOptionalToken();
      const res = (await http.post("/api/marketplace/redeem-code", { code })) as any;
      toast.success(res?.message || (language === "zh" ? "兑换成功，正在打开攻略！" : "Redeemed! Opening guide…"));
      setGlobalCode("");
      if (res?.data?.packetId) {
        router.push(`/travelPlans/${res.data.packetId}`);
      } else {
        fetchMarketplace();
      }
    } catch {
      toast.error(language === "zh" ? "兑换码无效或已被使用，请核对后重试" : "Invalid or already used code");
    } finally {
      setGlobalRedeeming(false);
    }
  };

  const openLockedPaywall = async (guide: MarketplaceGuide) => {
    setPaywallGuide(guide);
    setModalCode("");
    setPaywallExtras(null);
    setPaywallLoading(true);
    try {
      const res = (await http.get(`/api/marketplace/${guide.id}/extras`, {
        requiresAuth: false,
      })) as any;
      if (res?.data) {
        setPaywallExtras({
          creemEnabled: Boolean(res.data.creemEnabled),
          creatorProfile: res.data.creatorProfile,
        });
      }
    } catch {
      // non-fatal
    } finally {
      setPaywallLoading(false);
    }
  };

  const handlePaywallCreem = async () => {
    if (!paywallGuide) return;
    if (!isAuthenticated) {
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
      return;
    }
    setCreemLoading(true);
    try {
      await ensureOptionalToken();
      const res = (await http.post(`/api/marketplace/${paywallGuide.id}/creem-checkout`, {
        origin: window.location.origin,
      })) as any;
      if (res?.data?.url) {
        window.location.href = res.data.url;
      } else {
        toast.error(language === "zh" ? "创建支付失败" : "Checkout failed");
      }
    } catch {
      toast.error(language === "zh" ? "在线支付暂未配置，请先使用兑换码解锁" : "Online checkout not ready");
    } finally {
      setCreemLoading(false);
    }
  };

  const handlePaywallRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paywallGuide) return;
    const code = modalCode.trim().toUpperCase();
    if (!code) return;
    if (!isAuthenticated) {
      loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } });
      return;
    }
    setModalRedeeming(true);
    try {
      await ensureOptionalToken();
      await http.post(`/api/marketplace/${paywallGuide.id}/redeem`, { code });
      toast.success(language === "zh" ? "兑换成功！正在进入完整攻略 🎉" : "Unlocked! Opening guide…");
      const targetId = paywallGuide.id;
      setPaywallGuide(null);
      router.push(`/travelPlans/${targetId}`);
    } catch {
      toast.error(language === "zh" ? "兑换码无效或不属于该攻略" : "Invalid code for this guide");
    } finally {
      setModalRedeeming(false);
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

          {/* Global Direct Redeem Code Bar */}
          <form
            onSubmit={handleGlobalRedeem}
            className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-gradient-to-r from-amber-50/90 via-purple-50/80 to-pink-50/80 border border-purple-200/80 rounded-2xl p-2.5 sm:px-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-purple-900 flex-shrink-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-r from-amber-500 to-pink-500 text-white flex items-center justify-center">
                <KeyRound className="w-3.5 h-3.5" />
              </div>
              <span>{language === "zh" ? "兑换码直接领攻略" : "Redeem Guide Code"}</span>
            </div>
            <Input
              value={globalCode}
              onChange={(e) => setGlobalCode(e.target.value.toUpperCase())}
              placeholder={
                language === "zh"
                  ? "输入兑换码（如 PPG-XXXX-XXXX），兑换后直接获得完整攻略…"
                  : "Enter code (e.g. PPG-XXXX-XXXX) to unlock instantly…"
              }
              className="flex-1 bg-white border-purple-200 rounded-xl h-9 text-xs font-mono uppercase"
            />
            <Button
              type="submit"
              disabled={globalRedeeming}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 hover:from-purple-700 hover:to-pink-600 text-white border-0 text-xs font-bold flex-shrink-0"
            >
              {globalRedeeming ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
              {language === "zh" ? "立即兑换" : "Redeem"}
            </Button>
          </form>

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
                : getStaticMapCoverUrl(guide.previewCoords, isLockedPaid, guide.coarseCenter);

              const cardInner = (
                  <Card className="h-full overflow-hidden bg-white rounded-2xl border border-purple-100/80 hover:border-purple-300 hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 flex flex-col">
                    {/* Cover */}
                    <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-[#0f1024] via-purple-950 to-slate-900">
                      {coverUrl && !failedCovers[guide.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrl}
                          alt={guide.name}
                          className={cn(
                            "w-full h-full object-cover transition-transform duration-500",
                            isLockedPaid
                              ? "blur-md scale-110 brightness-50"
                              : "group-hover:scale-105"
                          )}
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

                      {/* Blurred Paywall Lock Overlay for Unpaid Paid Guides */}
                      {isLockedPaid ? (
                        <div className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px] flex flex-col items-center justify-center gap-1.5 z-10">
                          <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(168,85,247,0.45)] ring-2 ring-amber-300/60">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/images/paid-lock.jpg"
                              alt="Locked paid guide"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-black/65 border border-white/15 text-[11px] font-bold text-amber-200 tracking-wide">
                            {language === "zh" ? "付费解锁 · 支付后查看" : "Pay to Unlock"}
                          </span>
                        </div>
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                      )}

                      {/* Price / Status Badge */}
                      <div className="absolute top-2.5 left-2.5 z-20">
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
                        className="absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center transition active:scale-90"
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
                      <div className="absolute bottom-2.5 left-3 right-3 z-20 flex items-center justify-between text-white text-[11px] font-semibold">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm">
                            {guide.days} {language === "zh" ? "天" : "d"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm">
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
                        <span className={cn("font-semibold group-hover:translate-x-0.5 transition-transform", isLockedPaid ? "text-amber-600" : "text-purple-600")}>
                          {isLockedPaid
                            ? language === "zh"
                              ? "付费解锁 →"
                              : "Unlock →"
                            : language === "zh"
                            ? "查看详情 →"
                            : "View →"}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
              );

              if (isLockedPaid) {
                return (
                  <div
                    key={guide.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openLockedPaywall(guide)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") openLockedPaywall(guide);
                    }}
                    className="group block cursor-pointer text-left"
                  >
                    {cardInner}
                  </div>
                );
              }

              return (
                <Link key={guide.id} href={`/travelPlans/${guide.id}`} className="group block">
                  {cardInner}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Direct Pay & Unlock Modal (for locked paid guide cards) */}
      <Dialog open={Boolean(paywallGuide)} onOpenChange={(open) => !open && setPaywallGuide(null)}>
        <DialogContent className="sm:max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl overflow-hidden ring-2 ring-amber-300/60 flex-shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/paid-lock.jpg" alt="Locked" className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold truncate">{paywallGuide?.name}</div>
                <div className="text-xs font-normal text-gray-500">
                  {paywallGuide?.days} {language === "zh" ? "天" : "d"} · {paywallGuide?.places}{" "}
                  {language === "zh" ? "个精选地点 · 支付后立即解锁全图" : "stops · Unlock full map"}
                </div>
              </div>
            </DialogTitle>
          </DialogHeader>

          {paywallGuide && (
            <div className="space-y-4 pt-1">
              {paywallGuide.description && (
                <p className="text-xs text-gray-600 bg-gray-50 rounded-xl p-3 leading-relaxed">
                  {paywallGuide.description}
                </p>
              )}

              {paywallLoading ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-6 h-6 text-purple-600 animate-spin" />
                </div>
              ) : (
                <>
                  {paywallExtras?.creemEnabled && (
                    <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-purple-900">
                        <span className="flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-purple-600" />
                          {language === "zh" ? "在线直付（支付成功自动解锁）" : "Instant Online Checkout"}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                          Creem
                        </span>
                      </div>
                      <Button
                        type="button"
                        disabled={creemLoading}
                        onClick={handlePaywallCreem}
                        className="w-full h-10 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white border-0 font-bold"
                      >
                        {creemLoading && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                        {language === "zh"
                          ? `立即支付 ¥${paywallGuide.price} 解锁`
                          : `Pay ¥${paywallGuide.price} to Unlock`}
                      </Button>
                    </div>
                  )}

                  <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                      <KeyRound className="w-4 h-4 text-amber-600" />
                      {language === "zh" ? "使用兑换码解锁" : "Unlock with Redeem Code"}
                    </div>

                    {paywallExtras?.creatorProfile?.paymentQrUrl && (
                      <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-amber-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={paywallExtras.creatorProfile.paymentQrUrl}
                          alt="Creator Payment QR"
                          className="w-20 h-20 rounded-lg object-contain border"
                        />
                        <div className="text-[11px] text-gray-600 space-y-1">
                          <div className="font-semibold text-gray-900 flex items-center gap-1">
                            <QrCode className="w-3.5 h-3.5 text-amber-600" />
                            {language === "zh" ? "扫码联系作者获取兑换码" : "Scan to get code from creator"}
                          </div>
                          {paywallExtras.creatorProfile.paymentNote && (
                            <p>{paywallExtras.creatorProfile.paymentNote}</p>
                          )}
                          {paywallExtras.creatorProfile.contactInfo && (
                            <p className="text-purple-700 font-medium">
                              {paywallExtras.creatorProfile.contactInfo}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <form onSubmit={handlePaywallRedeem} className="flex gap-2">
                      <Input
                        value={modalCode}
                        onChange={(e) => setModalCode(e.target.value.toUpperCase())}
                        placeholder="PPG-XXXX-XXXX"
                        className="flex-1 bg-white font-mono text-xs uppercase rounded-xl h-9"
                      />
                      <Button
                        type="submit"
                        disabled={modalRedeeming || !modalCode.trim()}
                        className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                      >
                        {modalRedeeming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : language === "zh" ? "兑换" : "Redeem"}
                      </Button>
                    </form>
                  </div>

                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-gray-400">
                    <Lock className="w-3 h-3" />
                    <span>
                      {language === "zh"
                        ? "为保护创作者版权，付费攻略须解锁后才可查看地图标点"
                        : "Paid guide pins stay locked until unlocked"}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
