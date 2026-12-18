"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { SignInGate } from "@/components/SignInGate";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { indicatorClass, useSlidingIndicator } from "@/lib/motion";
import { formatPrice, isPhoneDevice, resumeCreditCheckout } from "@/lib/credits";
import { AlipayQrDialog, type AlipayQrPayment } from "@/components/AlipayQrDialog";
import { getCreatorHref, getCreatorName, type CreatorRef } from "@/lib/creators";
import { MySubscriptions } from "@/components/MySubscriptions";
import { MyUsername } from "@/components/MyUsername";
import { CheckoutProgress, useCheckoutStage } from "@/components/CheckoutProgress";
import {
  Receipt,
  BookmarkCheck,
  Heart,
  Route,
  UserRound,
  ArrowRight,
  Coins,
  CheckCircle2,
  Clock,
  Pencil,
  CreditCard,
  Trash2,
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

/** The parts of the code studio dashboard shown as a creator summary */
interface CreatorSummary {
  balance: number;
  summary: { totalGuides: number; totalViews: number; totalUnusedCodes: number };
  subscription?: { unusedCodes?: number } | null;
}

/** How long the "click again to delete" state waits before it lets go */
const CONFIRM_TIMEOUT_MS = 5000;

// Older copies were saved with an English suffix
const stripCopySuffix = (name: string) => name.replace(/\s*\(Copy\)\s*$/i, "");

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
  const { isAuthenticated, isLoading, user, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [activeTab, setActiveTab] = useState<"orders" | "library" | "clones">("orders");
  const { containerRef: tabRowRef, indicatorRef: tabBlockRef } = useSlidingIndicator(activeTab);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [purchasedGuides, setPurchasedGuides] = useState<GuideItem[]>([]);
  const [favoriteGuides, setFavoriteGuides] = useState<GuideItem[]>([]);
  const [cloneLogs, setCloneLogs] = useState<CloneLogItem[]>([]);
  const [creator, setCreator] = useState<CreatorSummary | null>(null);
  /** Unpaid order whose payment is being reopened */
  const [resumingId, setResumingId] = useState<number | null>(null);
  /** Unpaid order waiting for its confirming second delete click */
  const [armedDeleteId, setArmedDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [checkoutStage, setCheckoutStage] = useCheckoutStage();
  /** Known once the backend answers: it picks Alipay or Creem from the language */
  const [checkoutProvider, setCheckoutProvider] = useState<"creem" | "alipay" | null>(null);
  const [alipayQr, setAlipayQr] = useState<AlipayQrPayment | null>(null);

  // Coming back from the payment page closes the progress dialog; the order buttons follow it
  useEffect(() => {
    if (checkoutStage === null) setResumingId(null);
  }, [checkoutStage]);

  // A delete left armed would remove an order on a much later, unrelated click
  useEffect(() => {
    if (armedDeleteId === null) return;
    const timer = setTimeout(() => setArmedDeleteId(null), CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [armedDeleteId]);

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
      // Not awaited: the summary is extra, the records below must not wait for it
      http
        .get<{ data?: CreatorSummary }>("/api/creator/dashboard")
        .then((dash) => setCreator(dash?.data || null))
        .catch((err) => console.warn("Creator summary unavailable:", err));
      const res = (await http.get("/api/me/activity")) as any;
      if (res?.data) {
        // Redemptions are listed under the library tab; orders here are credit purchases only
        setOrders(((res.data.orders || []) as OrderItem[]).filter((o) => o.channel !== "redeem"));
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

  const handleResumePayment = async (order: OrderItem) => {
    setArmedDeleteId(null);
    setResumingId(order.id);
    setCheckoutProvider(null);
    setCheckoutStage("creating");
    try {
      // A fresh checkout under a new order; the old unpaid order is hidden by the backend.
      // Chinese pages pay with Alipay when the backend has it, others with Creem
      const result = await resumeCreditCheckout(order.id, language);
      if (result.provider === "alipay" && (!isPhoneDevice() || !result.url) && result.qrcodeUrl) {
        setCheckoutStage(null);
        setResumingId(null);
        setAlipayQr({
          orderId: result.orderId,
          qrcodeUrl: result.qrcodeUrl,
          credits: order.credits ?? undefined,
          priceCny: result.priceCny,
        });
        return;
      }
      setCheckoutProvider(result.provider);
      setCheckoutStage("opening");
      window.location.href = result.url;
    } catch (err) {
      console.error("Failed to resume checkout:", err);
      setCheckoutStage(null);
      if (err instanceof HttpError && err.status === 404) {
        toast.error(isZh ? "这笔订单已支付或已删除" : "This order was already paid or removed");
        fetchActivity();
      } else if (err instanceof HttpError && err.status === 410) {
        toast.error(isZh ? "这个积分包已下架，请到购买积分页重新选择" : "This pack is no longer sold. Pick one on the credits page");
      } else {
        toast.error(isZh ? "无法打开支付页面，请稍后重试" : "Could not open checkout, please try again");
      }
    }
  };

  const handleDeleteOrder = async (order: OrderItem) => {
    if (armedDeleteId !== order.id) {
      setArmedDeleteId(order.id);
      return;
    }
    setArmedDeleteId(null);
    setDeletingId(order.id);
    try {
      await http.delete(`/api/credits/orders/${order.id}`);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      toast.success(isZh ? "订单已删除" : "Order removed");
    } catch (err) {
      console.error("Failed to remove order:", err);
      if (err instanceof HttpError && err.status === 404) {
        toast.error(isZh ? "这笔订单已支付或已删除" : "This order was already paid or removed");
        fetchActivity();
      } else {
        toast.error(isZh ? "删除失败，请稍后重试" : "Could not remove the order, please try again");
      }
    } finally {
      setDeletingId(null);
    }
  };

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
      <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8" role="status" aria-label={isZh ? "正在加载个人中心" : "Loading your profile"}>
        <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
          <div className="rounded-3xl bg-white border border-brand-100 p-6 sm:p-8 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 flex-shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-6 w-40 rounded bg-gray-200" />
              <div className="h-3.5 w-56 max-w-full rounded bg-gray-100" />
              <div className="h-3.5 w-28 rounded bg-gray-100" />
            </div>
          </div>
          <div className="h-12 rounded-2xl bg-gray-100" />
          <div className="rounded-3xl bg-white border border-gray-200/80 p-5 sm:p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 rounded-2xl bg-gray-50 border border-gray-100" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <SignInGate
        title={isZh ? "登录查看个人中心" : "Sign in to view your profile"}
        text={
          isZh
            ? "查看积分订单、兑换和收藏的路线，以及你保存的路线。"
            : "See your credit orders, redeemed and favorite routes, and routes you saved."
        }
      />
    );
  }

  if (error) {
    return <LoadError kind={error === "notFound" ? "failed" : error} onRetry={fetchActivity} />;
  }

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* User Profile Header Card */}
        <div className="rounded-3xl bg-white border border-brand-100 p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt=""
                  className="w-16 h-16 rounded-2xl object-cover flex-shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-16 h-16 rounded-2xl bg-brand-600 text-white flex items-center justify-center text-2xl font-extrabold flex-shrink-0"
                >
                  {user?.name?.charAt(0).toUpperCase() || "U"}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 truncate">{user?.name || "Traveler"}</h1>
                {user?.email && <p className="text-xs sm:text-sm text-gray-500 truncate">{user.email}</p>}
                <MyUsername isZh={isZh} />
              </div>
            </div>

            {/* My routes and Access codes are already in the main navigation */}
            <div className="flex flex-wrap items-center gap-2">
              {user?.sub && (
                <Button asChild variant="outline" size="sm" className="rounded-xl h-11">
                  <Link href={getCreatorHref({ id: user.sub })}>
                    <UserRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    {isZh ? "我的创作者主页" : "My creator page"}
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="rounded-xl h-11">
                <Link href="/credits">
                  <Coins className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isZh ? "购买积分" : "Buy credits"}
                </Link>
              </Button>
            </div>
          </div>

          {/* Creator summary: what a creator checks before making codes */}
          {creator && (creator.summary.totalGuides > 0 || creator.balance > 0) && (
            <dl className="mt-5 pt-4 border-t border-gray-100 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm">
              <div className="flex items-baseline gap-1.5">
                <dt className="text-gray-600">{isZh ? "积分" : "Credits"}</dt>
                <dd className="font-bold text-gray-900 tabular-nums">{creator.balance}</dd>
              </div>
              {creator.summary.totalGuides > 0 && (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="text-gray-600">{isZh ? "路线浏览" : "Route views"}</dt>
                    <dd className="font-bold text-gray-900 tabular-nums">{creator.summary.totalViews}</dd>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="text-gray-600">{isZh ? "未用的分享码" : "Unused codes"}</dt>
                    <dd className="font-bold text-gray-900 tabular-nums">
                      {creator.summary.totalUnusedCodes + (creator.subscription?.unusedCodes || 0)}
                    </dd>
                  </div>
                  <Link href="/creator" className="tap-area sm:ml-auto inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                    {isZh ? "管理分享码" : "Manage codes"}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </>
              )}
            </dl>
          )}
        </div>

        {/* Navigation Tabs */}
        <div
          ref={tabRowRef}
          role="tablist"
          aria-label={isZh ? "个人记录" : "Your records"}
          className="relative isolate grid grid-cols-3 gap-1 rounded-2xl bg-gray-100 p-1"
        >
          {/* The white block slides to the chosen record */}
          <span ref={tabBlockRef} aria-hidden="true" className={cn(indicatorClass, "rounded-xl bg-white shadow-sm")} />
          {(
            [
              { id: "orders", labelZh: "积分订单", labelEn: "Credit orders", count: orders.length, icon: Receipt },
              {
                id: "library",
                labelZh: "兑换和收藏",
                labelEn: "Library",
                count: purchasedGuides.length + favoriteGuides.length,
                icon: BookmarkCheck,
              },
              { id: "clones", labelZh: "我保存的路线", labelEn: "Saved routes", count: cloneLogs.length, icon: Route },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`profile-tab-${tab.id}`}
                aria-selected={active}
                data-indicator-active={active}
                aria-controls={`profile-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  const ids = ["orders", "library", "clones"] as const;
                  const next = ids[(ids.indexOf(tab.id) + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
                  setActiveTab(next);
                  document.getElementById(`profile-tab-${next}`)?.focus();
                }}
                className={cn(
                  "relative z-[1] min-h-11 px-1.5 sm:px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors",
                  active ? "text-brand-700" : "text-gray-600 hover:text-gray-900"
                )}
              >
                <Icon className="w-4 h-4 hidden sm:block" aria-hidden="true" />
                <span className="truncate">{isZh ? tab.labelZh : tab.labelEn}</span>
                <span className="text-xs text-gray-500 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Purchase Orders */}
        {activeTab === "orders" && (
          <Card role="tabpanel" id="profile-panel-orders" aria-labelledby="profile-tab-orders" className="rounded-3xl border-gray-200/80 shadow-sm">
            <CardContent className="p-5 sm:p-6">
              {orders.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <Receipt className="w-10 h-10 text-gray-300 mx-auto" />
                  <p className="text-sm text-gray-600">
                    {isZh ? "还没有积分订单。兑换的路线在「兑换和收藏」里。" : "No credit orders yet. Redeemed routes are under Library."}
                  </p>
                  <Button asChild variant="outline" className="rounded-xl h-11">
                    <Link href="/credits">
                      {isZh ? "去购买积分" : "Buy credits"}
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 stagger-in">
                  {orders.map((order) => {
                    const isPaid = order.status === "paid";
                    const canResume = order.status === "pending" &&
                      (order.channel === "creem" || order.channel === "alipay") &&
                      Boolean(order.credits);
                    const busy = resumingId !== null || deletingId === order.id;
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
                                "inline-flex items-center gap-1 text-micro font-semibold px-2 py-0.5 rounded-full",
                                isPaid
                                  ? "bg-gray-100 text-gray-700"
                                  : "bg-amber-50 text-amber-700"
                              )}
                            >
                              {isPaid ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {isPaid ? (isZh ? "已支付" : "Paid") : isZh ? "待支付" : "Pending"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                            <span className="tabular-nums">
                              {isZh ? "订单号 " : "Order "}
                              {order.orderNumber}
                            </span>
                            <span>{formatTime(order.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 flex-shrink-0">
                          <span className="text-base font-extrabold text-gray-900 tabular-nums">
                            {formatPrice({ cny: order.totalPrice, usd: order.totalPriceUsd }, isZh)}
                          </span>
                          {canResume && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className={cn(
                                  "tap-area rounded-xl text-xs h-9",
                                  armedDeleteId === order.id
                                    ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800"
                                    : "text-gray-600"
                                )}
                                disabled={busy}
                                onClick={() => handleDeleteOrder(order)}
                                aria-label={
                                  armedDeleteId === order.id
                                    ? isZh
                                      ? `再点一次确认删除订单 ${order.orderNumber}`
                                      : `Click again to remove order ${order.orderNumber}`
                                    : isZh
                                    ? `删除订单 ${order.orderNumber}`
                                    : `Remove order ${order.orderNumber}`
                                }
                              >
                                <Trash2 className="w-3 h-3 mr-1" aria-hidden="true" />
                                {armedDeleteId === order.id ? (isZh ? "确认删除" : "Confirm") : isZh ? "删除" : "Remove"}
                              </Button>
                              <Button
                                size="sm"
                                className="tap-area rounded-xl text-xs h-9"
                                disabled={busy}
                                onClick={() => handleResumePayment(order)}
                              >
                                <CreditCard className="w-3 h-3 mr-1" aria-hidden="true" />
                                {isZh ? "继续支付" : "Pay now"}
                              </Button>
                            </>
                          )}
                          {order.subscribedCreator && (
                            <Button asChild size="sm" variant="outline" className="tap-area rounded-xl text-xs h-9">
                              <Link href={getCreatorHref(order.subscribedCreator)}>
                                {isZh ? "创作者主页" : "Creator page"}
                                <ArrowRight className="w-3 h-3 ml-1" aria-hidden="true" />
                              </Link>
                            </Button>
                          )}
                          {order.packetId && (
                            <Button asChild size="sm" variant="outline" className="tap-area rounded-xl text-xs h-9">
                              <Link href={`/travelPlans/${order.packetId}`}>
                                {isZh ? "查看路线" : "Open"}
                                <ArrowRight className="w-3 h-3 ml-1" aria-hidden="true" />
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
          <div role="tabpanel" id="profile-panel-library" aria-labelledby="profile-tab-library" className="space-y-6">
            <MySubscriptions />
            <Card className="rounded-3xl border-gray-200/80 shadow-sm">
              <CardContent className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  {isZh ? `已兑换路线（${purchasedGuides.length}）` : `Redeemed routes (${purchasedGuides.length})`}
                </h2>
                {purchasedGuides.length === 0 ? (
                  <p className="text-xs text-gray-500 py-4">
                    {isZh ? "还没有兑换过路线。" : "No redeemed routes yet."}{" "}
                    <Link href="/travelPlans" className="font-semibold text-brand-700 hover:text-brand-800 underline-offset-2 hover:underline">
                      {isZh ? "去精选路线看看" : "Browse routes"}
                    </Link>
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger-in">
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
                  <Heart className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  {isZh ? `收藏的路线（${favoriteGuides.length}）` : `Favorite routes (${favoriteGuides.length})`}
                </h2>
                {favoriteGuides.length === 0 ? (
                  <p className="text-xs text-gray-500 py-4">
                    {isZh ? "还没有收藏的路线。" : "No favorites yet."}{" "}
                    <Link href="/travelPlans" className="font-semibold text-brand-700 hover:text-brand-800 underline-offset-2 hover:underline">
                      {isZh ? "去精选路线看看" : "Browse routes"}
                    </Link>
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger-in">
                    {favoriteGuides.map((g) => (
                      <Link
                        key={g.id}
                        href={`/travelPlans/${g.id}`}
                        className="rounded-2xl border border-gray-100 hover:border-brand-200 bg-white p-4 flex items-center justify-between gap-3 transition hover:shadow-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 truncate">{g.name}</div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {formatTime(g.favoritedAt)}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-gray-400 flex-shrink-0" aria-hidden="true" />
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
          <Card role="tabpanel" id="profile-panel-clones" aria-labelledby="profile-tab-clones" className="rounded-3xl border-gray-200/80 shadow-sm">
            <CardContent className="p-5 sm:p-6">
              {cloneLogs.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <Route className="w-10 h-10 text-gray-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm text-gray-600">
                    {isZh
                      ? "还没有保存的路线。兑换永久卡或保存免费路线后，会出现在这里，也会出现在「我的路线」里。"
                      : "No saved routes yet. Redeem a permanent code or save a free route and it shows up here and in My routes."}
                  </p>
                  <Button asChild variant="outline" className="rounded-xl h-11">
                    <Link href="/travelPlans">{isZh ? "去精选路线看看" : "Browse routes"}</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 stagger-in">
                  {cloneLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-gray-100 hover:border-brand-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-gray-900 truncate">
                            {stripCopySuffix(log.clonedPacketName)}
                          </span>
                          <span className="text-micro px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium">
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
                        <Button asChild size="sm" variant="outline" className="tap-area rounded-xl text-xs h-9">
                          <Link href={`/packets/${log.clonedPacketId}/view`}>
                            {isZh ? "查看" : "Open"}
                          </Link>
                        </Button>
                        <Button asChild size="sm" variant="outline" className="tap-area rounded-xl text-xs h-9">
                          <Link href={`/createTravelPlan?packetId=${log.clonedPacketId}`}>
                            <Pencil className="w-3 h-3 mr-1" aria-hidden="true" />
                            {isZh ? "编辑" : "Edit"}
                          </Link>
                        </Button>
                        {log.sourceType === "marketplace" && (
                          <Button asChild size="sm" variant="outline" className="tap-area rounded-xl text-xs h-9">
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
      <CheckoutProgress stage={checkoutStage} isZh={isZh} provider={checkoutProvider} />
      <AlipayQrDialog
        payment={alipayQr}
        isZh={isZh}
        onPaid={() => toast.success(isZh ? "付款成功，积分已到账" : "Paid. Your credits have been added")}
        onClose={() => {
          setAlipayQr(null);
          fetchActivity();
        }}
      />
    </div>
  );
}
