"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/credits";
import { getCreatorHref, getCreatorName, type CreatorRef } from "@/lib/creators";
import { MySubscriptions } from "@/components/MySubscriptions";
import { MyUsername } from "@/components/MyUsername";
import {
  User,
  Receipt,
  BookmarkCheck,
  Heart,
  GitFork,
  Loader2,
  ExternalLink,
  ArrowRight,
  Map,
  Coins,
  KeyRound,
  CheckCircle2,
  Clock,
  Pencil,
} from "lucide-react";

interface OrderItem {
  id: number;
  orderNumber: string;
  packetId: number | null;
  guideName: string;
  /** Set when this order redeemed a subscription code */
  subscribedCreator?: CreatorRef | null;
  isPublic: boolean;
  totalPrice: number;
  totalPriceUsd: number;
  /** Credits bought by this order, null for anything else */
  credits: number | null;
  status: string;
  channel: string;
  createdAt: string;
}

interface GuideItem {
  id: number;
  name: string;
  description: string;
  isPublic: boolean;
  acquiredAt?: string;
  accessExpiresAt?: string | null;
  favoritedAt?: string;
}

interface CloneLogItem {
  id: number;
  sourcePacketId: number;
  sourcePacketName: string;
  clonedPacketId: number;
  clonedPacketName: string;
  sourceType: "marketplace" | "shared" | "showcase" | "redeem";
  createdAt: string;
}

export default function ProfilePage() {
  const { isAuthenticated, isLoading, user, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [activeTab, setActiveTab] = useState<"orders" | "library" | "clones">("orders");
  const [summary, setSummary] = useState({
    ordersCount: 0,
    purchasedCount: 0,
    favoritesCount: 0,
    clonesCount: 0,
    myPlansCount: 0,
  });
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [purchasedGuides, setPurchasedGuides] = useState<GuideItem[]>([]);
  const [favoriteGuides, setFavoriteGuides] = useState<GuideItem[]>([]);
  const [cloneLogs, setCloneLogs] = useState<CloneLogItem[]>([]);

  const fetchActivity = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError(null);
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently({ cacheMode: "on" });
        useAuthStore.getState().setToken(token);
      }
      const res = (await http.get("/api/me/activity")) as any;
      if (res?.data) {
        setSummary(res.data.summary || summary);
        setOrders(res.data.orders || []);
        setPurchasedGuides(res.data.purchasedGuides || []);
        setFavoriteGuides(res.data.favoriteGuides || []);
        setCloneLogs(res.data.cloneLogs || []);
      }
    } catch (err) {
      console.error("Failed to fetch user activity:", err);
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      fetchActivity();
    } else if (!isLoading && !isAuthenticated) {
      setLoading(false);
    }
  }, [isLoading, isAuthenticated, fetchActivity]);

  const formatTime = (raw?: string) => {
    if (!raw) return "";
    return new Date(raw).toLocaleString(isZh ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (isLoading || (isAuthenticated && loading)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="w-9 h-9 text-brand-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <Card className="max-w-md w-full rounded-3xl border-brand-100 shadow-lg">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
              <User className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">
              {isZh ? "登录查看个人中心" : "Sign in to view your Profile"}
            </h1>
            <p className="text-sm text-gray-500">
              {isZh
                ? "查看积分订单、兑换记录、收藏和路线副本。"
                : "View credit orders, redeemed routes, favorites and copies."}
            </p>
            <Button
              onClick={() => loginWithRedirect({ appState: { returnTo: "/profile" }, authorizationParams: { ui_locales: getAuth0UiLocale(language) } })}
              className="w-full h-11 rounded-xl bg-brand-600 text-white border-0 font-semibold"
            >
              {isZh ? "立即登录" : "Sign In"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return <LoadError kind={error === "notFound" ? "failed" : error} onRetry={fetchActivity} />;
  }

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* User Profile Header Card */}
        <div className="rounded-3xl bg-[#0c0e1c] text-white p-6 sm:p-8 relative overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at 12% 20%, rgba(29,135,204,0.28), transparent 60%)",
            }}
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={user.name || "User"}
                  className="w-16 h-16 rounded-2xl object-cover ring-2 ring-brand-400/50"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-brand-600 flex items-center justify-center text-2xl font-extrabold">
                  {user?.name?.charAt(0).toUpperCase() || "U"}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold truncate">{user?.name || "Traveler"}</h1>
                {user?.email && <p className="text-xs sm:text-sm text-gray-300 truncate">{user.email}</p>}
                <MyUsername isZh={isZh} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild
                  variant="outline"
                  size="sm"
                  className="rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                <Link href="/packets">
                  <Map className="w-4 h-4 mr-1.5" />
                  {isZh ? "我的旅行计划" : "My Plans"} ({summary.myPlansCount})
                </Link>
              </Button>
              <Button asChild
                  variant="outline"
                  size="sm"
                  className="rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                <Link href="/creator">
                  <KeyRound className="w-4 h-4 mr-1.5" />
                  {isZh ? "分享码管理" : "Access codes"}
                </Link>
              </Button>
              <Button asChild size="sm" className="rounded-xl bg-brand-600 text-white border-0">
                <Link href="/credits">
                  <Coins className="w-4 h-4 mr-1.5" />
                  {isZh ? "购买积分" : "Buy credits"}
                </Link>
              </Button>
            </div>
          </div>

          {/* 4 Quick Stats */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/10">
            {[
              { label: isZh ? "订单与兑换" : "Orders & codes", value: summary.ordersCount, icon: Receipt, color: "text-brand-300" },
              { label: isZh ? "已兑换路线" : "Redeemed", value: summary.purchasedCount, icon: BookmarkCheck, color: "text-emerald-300" },
              { label: isZh ? "收藏路线" : "Favorites", value: summary.favoritesCount, icon: Heart, color: "text-pink-300" },
              { label: isZh ? "路线副本" : "Copies", value: summary.clonesCount, icon: GitFork, color: "text-cyan-300" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between text-xs text-gray-300">
                    <span>{s.label}</span>
                    <Icon className={cn("w-4 h-4", s.color)} />
                  </div>
                  <div className="text-2xl font-extrabold mt-1">{s.value}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-1">
          {(
            [
              { id: "orders", labelZh: `积分订单 & 兑换记录 (${orders.length})`, labelEn: `Credit Orders & Redemptions (${orders.length})`, icon: Receipt },
              {
                id: "library",
                labelZh: `已兑换 & 收藏 (${purchasedGuides.length + favoriteGuides.length})`,
                labelEn: `Library (${purchasedGuides.length + favoriteGuides.length})`,
                icon: BookmarkCheck,
              },
              { id: "clones", labelZh: `路线副本 (${cloneLogs.length})`, labelEn: `Copies (${cloneLogs.length})`, icon: GitFork },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "px-4 py-2.5 rounded-2xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition-all",
                  active
                    ? "bg-brand-600 text-white shadow-md"
                    : "bg-white border border-gray-200 text-gray-600 hover:border-brand-200 hover:text-brand-700"
                )}
              >
                <Icon className="w-4 h-4" />
                {isZh ? tab.labelZh : tab.labelEn}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Purchase Orders */}
        {activeTab === "orders" && (
          <Card className="rounded-3xl border-gray-200/80 shadow-sm">
            <CardContent className="p-5 sm:p-6">
              {orders.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <Receipt className="w-10 h-10 text-gray-300 mx-auto" />
                  <p className="text-sm text-gray-500">
                    {isZh ? "还没有积分订单或兑换记录" : "No credit orders or redemptions yet"}
                  </p>
                  <Button asChild variant="outline" className="rounded-xl">
                    <Link href="/travelPlans">
                      {isZh ? "去看精选路线" : "Explore Routes"}
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const isPaid = order.status === "paid";
                    return (
                      <div
                        key={order.id}
                        className="rounded-2xl border border-gray-100 hover:border-brand-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-gray-900 text-sm truncate">
                              {order.credits
                                ? isZh
                                  ? `${order.credits} 积分`
                                  : `${order.credits} credits`
                                : order.subscribedCreator
                                ? `${isZh ? "阅读订阅" : "Subscription"} · ${getCreatorName(order.subscribedCreator, isZh)}`
                                : order.guideName}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full",
                                isPaid
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                              )}
                            >
                              {isPaid ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {isPaid
                                ? order.channel === "redeem"
                                  ? isZh
                                    ? "已兑换"
                                    : "Redeemed"
                                  : isZh
                                  ? "已支付"
                                  : "Paid"
                                : isZh
                                ? "待支付"
                                : "Pending"}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-medium">
                              {order.channel === "creem"
                                ? "Creem"
                                : order.channel === "redeem"
                                ? isZh
                                  ? "分享码"
                                  : "Redeem Code"
                                : isZh
                                ? "在线支付"
                                : "Online"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                            <span className="font-mono">{order.orderNumber}</span>
                            <span>{formatTime(order.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 flex-shrink-0">
                          {order.channel !== "redeem" && (
                            <span className="text-base font-extrabold text-gray-900">
                              {formatPrice({ cny: order.totalPrice, usd: order.totalPriceUsd }, isZh)}
                            </span>
                          )}
                          {order.subscribedCreator && (
                            <Button asChild size="sm" variant="outline" className="rounded-xl text-xs h-8">
                              <Link href={getCreatorHref(order.subscribedCreator)}>
                                {isZh ? "创作者主页" : "Creator page"}
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </Link>
                            </Button>
                          )}
                          {order.packetId && (
                            <Button asChild size="sm" variant="outline" className="rounded-xl text-xs h-8">
                              <Link href={`/travelPlans/${order.packetId}`}>
                                {isZh ? "查看路线" : "Open"}
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </Link>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Tab 2: Unlocked & Favorited Guides */}
        {activeTab === "library" && (
          <div className="space-y-6">
            <MySubscriptions />
            <Card className="rounded-3xl border-gray-200/80 shadow-sm">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                  {isZh ? `已兑换路线 (${purchasedGuides.length})` : `Redeemed Routes (${purchasedGuides.length})`}
                </h2>
                {purchasedGuides.length === 0 ? (
                  <p className="text-xs text-gray-500 py-4">{isZh ? "还没有兑换过路线" : "No redeemed routes yet"}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {purchasedGuides.map((g) => (
                      <Link
                        key={g.id}
                        href={`/travelPlans/${g.id}`}
                        className="rounded-2xl border border-gray-100 hover:border-brand-300 bg-white p-4 flex items-center justify-between gap-3 transition hover:shadow-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 truncate">{g.name}</div>
                          <div className="text-xs text-gray-500 mt-0.5 truncate">
                            {!g.accessExpiresAt
                              ? formatTime(g.acquiredAt)
                              : new Date(g.accessExpiresAt).getTime() > Date.now()
                              ? `${isZh ? "1 日码有效至" : "1-day access until"} ${formatTime(g.accessExpiresAt)}`
                              : isZh
                              ? "1 日码已过期"
                              : "1-day access ended"}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-brand-500 flex-shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-gray-200/80 shadow-sm">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Heart className="w-4 h-4 text-pink-500" />
                  {isZh ? `收藏的路线 (${favoriteGuides.length})` : `Favorite Routes (${favoriteGuides.length})`}
                </h2>
                {favoriteGuides.length === 0 ? (
                  <p className="text-xs text-gray-500 py-4">{isZh ? "还没有收藏的路线" : "No favorites yet"}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {favoriteGuides.map((g) => (
                      <Link
                        key={g.id}
                        href={`/travelPlans/${g.id}`}
                        className="rounded-2xl border border-gray-100 hover:border-pink-300 bg-white p-4 flex items-center justify-between gap-3 transition hover:shadow-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 truncate">{g.name}</div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {formatTime(g.favoritedAt)}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-pink-500 flex-shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Tab 3: Clone History */}
        {activeTab === "clones" && (
          <Card className="rounded-3xl border-gray-200/80 shadow-sm">
            <CardContent className="p-5 sm:p-6">
              {cloneLogs.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <GitFork className="w-10 h-10 text-gray-300 mx-auto" />
                  <p className="text-sm text-gray-500">
                    {isZh
                      ? "还没有路线副本。兑换永久卡，或保存免费路线、分享链接后，会显示在这里。"
                      : "No copies yet. Redeem a permanent code or save a free route to see it here."}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {cloneLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-gray-100 hover:border-brand-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-gray-900 truncate">
                            {log.clonedPacketName}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 font-medium">
                            {log.sourceType === "shared"
                              ? isZh
                                ? "来自好友分享"
                                : "From Share Link"
                              : log.sourceType === "redeem"
                              ? isZh
                                ? "来自分享码"
                                : "From Code"
                              : isZh
                              ? "来自精选路线"
                              : "From Routes"}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          {isZh ? "原路线：" : "Source: "}
                          <span className="text-gray-700 font-medium">{log.sourcePacketName}</span>
                          <span className="mx-2 text-gray-300">·</span>
                          <span>{formatTime(log.createdAt)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button asChild size="sm" className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs h-8">
                          <Link href={`/createTravelPlan?packetId=${log.clonedPacketId}`}>
                            <Pencil className="w-3 h-3 mr-1" />
                            {isZh ? "编辑我的副本" : "Edit My Copy"}
                          </Link>
                        </Button>
                        {log.sourceType === "marketplace" && (
                          <Button asChild size="sm" variant="outline" className="rounded-xl text-xs h-8">
                            <Link href={`/travelPlans/${log.sourcePacketId}`}>
                              {isZh ? "看原路线" : "Original"}
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
