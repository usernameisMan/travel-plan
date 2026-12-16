"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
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
  Sparkles,
  CheckCircle2,
  Clock,
  Pencil,
} from "lucide-react";

interface OrderItem {
  id: number;
  orderNumber: string;
  packetId: number | null;
  guideName: string;
  isPublic: boolean;
  totalPrice: number;
  status: string;
  channel: string;
  createdAt: string;
}

interface GuideItem {
  id: number;
  name: string;
  description: string;
  price: number;
  isPublic: boolean;
  acquiredAt?: string;
  favoritedAt?: string;
}

interface CloneLogItem {
  id: number;
  sourcePacketId: number;
  sourcePacketName: string;
  clonedPacketId: number;
  clonedPacketName: string;
  sourceType: "marketplace" | "shared";
  createdAt: string;
}

export default function ProfilePage() {
  const { isAuthenticated, isLoading, user, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [loading, setLoading] = useState(true);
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
      toast.error(isZh ? "加载个人记录失败" : "Failed to load activity");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, getAccessTokenSilently, isZh]);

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
        <Loader2 className="w-9 h-9 text-purple-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <Card className="max-w-md w-full rounded-3xl border-purple-100 shadow-lg">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
              <User className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">
              {isZh ? "登录查看个人中心" : "Sign in to view your Profile"}
            </h1>
            <p className="text-sm text-gray-500">
              {isZh
                ? "查看你的攻略购买订单、已解锁攻略、收藏夹与克隆历史记录。"
                : "View your guide orders, unlocked library, favorites, and clone history."}
            </p>
            <Button
              onClick={() => loginWithRedirect({ authorizationParams: { ui_locales: getAuth0UiLocale(language) } })}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white border-0 font-semibold"
            >
              {isZh ? "立即登录" : "Sign In"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-50/40 via-white to-white py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* User Profile Header Card */}
        <div className="rounded-3xl bg-[#0c0e1c] text-white p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at 12% 20%, rgba(168,85,247,0.32), transparent 55%), radial-gradient(circle at 88% 80%, rgba(236,72,153,0.22), transparent 55%)",
            }}
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={user.name || "User"}
                  className="w-16 h-16 rounded-2xl object-cover ring-2 ring-purple-400/50"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-2xl font-black">
                  {user?.name?.charAt(0).toUpperCase() || "U"}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-black truncate">{user?.name || "Traveler"}</h1>
                {user?.email && <p className="text-xs sm:text-sm text-gray-300 truncate">{user.email}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link href="/packets">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  <Map className="w-4 h-4 mr-1.5" />
                  {isZh ? "我的旅行计划" : "My Plans"} ({summary.myPlansCount})
                </Button>
              </Link>
              <Link href="/creator">
                <Button
                  size="sm"
                  className="rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
                >
                  <Sparkles className="w-4 h-4 mr-1.5" />
                  {isZh ? "创作者中心" : "Creator Studio"}
                </Button>
              </Link>
            </div>
          </div>

          {/* 4 Quick Stats */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/10">
            {[
              { label: isZh ? "购买订单" : "Orders", value: summary.ordersCount, icon: Receipt, color: "text-purple-300" },
              { label: isZh ? "已解锁攻略" : "Unlocked", value: summary.purchasedCount, icon: BookmarkCheck, color: "text-emerald-300" },
              { label: isZh ? "收藏攻略" : "Favorites", value: summary.favoritesCount, icon: Heart, color: "text-pink-300" },
              { label: isZh ? "克隆记录" : "Clones", value: summary.clonesCount, icon: GitFork, color: "text-cyan-300" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between text-xs text-gray-300">
                    <span>{s.label}</span>
                    <Icon className={cn("w-4 h-4", s.color)} />
                  </div>
                  <div className="text-2xl font-black mt-1">{s.value}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: "orders", labelZh: `购买记录 (${orders.length})`, labelEn: `Orders (${orders.length})`, icon: Receipt },
              {
                id: "library",
                labelZh: `已购 & 收藏 (${purchasedGuides.length + favoriteGuides.length})`,
                labelEn: `Library (${purchasedGuides.length + favoriteGuides.length})`,
                icon: BookmarkCheck,
              },
              { id: "clones", labelZh: `克隆记录 (${cloneLogs.length})`, labelEn: `Clones (${cloneLogs.length})`, icon: GitFork },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "px-4 py-2.5 rounded-2xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition-all",
                  active
                    ? "bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-md"
                    : "bg-white border border-gray-200 text-gray-600 hover:border-purple-200 hover:text-purple-700"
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
                    {isZh ? "暂无购买订单记录" : "No purchase orders yet"}
                  </p>
                  <Link href="/travelPlans">
                    <Button variant="outline" className="rounded-xl">
                      {isZh ? "去逛逛攻略市场" : "Explore Marketplace"}
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const isPaid = order.status === "paid";
                    return (
                      <div
                        key={order.id}
                        className="rounded-2xl border border-gray-100 hover:border-purple-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-gray-900 text-sm truncate">
                              {order.guideName}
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
                                ? isZh
                                  ? "已支付"
                                  : "Paid"
                                : isZh
                                ? "待支付"
                                : "Pending"}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium">
                              {order.channel === "creem"
                                ? "Creem"
                                : order.channel === "redeem"
                                ? isZh
                                  ? "兑换码"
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
                          <span className="text-base font-extrabold text-gray-900">
                            ¥{order.totalPrice.toFixed(2)}
                          </span>
                          {order.packetId && (
                            <Link href={`/travelPlans/${order.packetId}`}>
                              <Button size="sm" variant="outline" className="rounded-xl text-xs h-8">
                                {isZh ? "查看攻略" : "Open"}
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </Button>
                            </Link>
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
            <Card className="rounded-3xl border-gray-200/80 shadow-sm">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                  {isZh ? `已解锁攻略 (${purchasedGuides.length})` : `Unlocked Guides (${purchasedGuides.length})`}
                </h2>
                {purchasedGuides.length === 0 ? (
                  <p className="text-xs text-gray-400 py-4">{isZh ? "暂无已解锁攻略" : "No unlocked guides yet"}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {purchasedGuides.map((g) => (
                      <Link
                        key={g.id}
                        href={`/travelPlans/${g.id}`}
                        className="rounded-2xl border border-gray-100 hover:border-purple-300 bg-white p-4 flex items-center justify-between gap-3 transition hover:shadow-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 truncate">{g.name}</div>
                          <div className="text-xs text-gray-500 mt-0.5 truncate">
                            {formatTime(g.acquiredAt)}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-purple-500 flex-shrink-0" />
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
                  {isZh ? `收藏的攻略 (${favoriteGuides.length})` : `Favorited Guides (${favoriteGuides.length})`}
                </h2>
                {favoriteGuides.length === 0 ? (
                  <p className="text-xs text-gray-400 py-4">{isZh ? "暂无收藏攻略" : "No favorites yet"}</p>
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
                            {g.price > 0 ? `¥${g.price}` : isZh ? "免费" : "Free"} · {formatTime(g.favoritedAt)}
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
                      ? "暂无克隆记录。从攻略市场或分享链接一键克隆行程后，会在这里记录来源。"
                      : "No clone records yet. Fork any guide or shared trip to see it tracked here."}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {cloneLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-gray-100 hover:border-purple-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-gray-900 truncate">
                            {log.clonedPacketName}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 font-medium">
                            {log.sourceType === "shared"
                              ? isZh
                                ? "来自好友分享"
                                : "From Share Link"
                              : isZh
                              ? "来自攻略市场"
                              : "From Marketplace"}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          {isZh ? "源攻略：" : "Source: "}
                          <span className="text-gray-700 font-medium">{log.sourcePacketName}</span>
                          <span className="mx-2 text-gray-300">·</span>
                          <span>{formatTime(log.createdAt)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Link href={`/createTravelPlan?packetId=${log.clonedPacketId}`}>
                          <Button size="sm" className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs h-8">
                            <Pencil className="w-3 h-3 mr-1" />
                            {isZh ? "编辑我的副本" : "Edit My Copy"}
                          </Button>
                        </Link>
                        {log.sourceType === "marketplace" && (
                          <Link href={`/travelPlans/${log.sourcePacketId}`}>
                            <Button size="sm" variant="outline" className="rounded-xl text-xs h-8">
                              {isZh ? "看原攻略" : "Original"}
                            </Button>
                          </Link>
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
