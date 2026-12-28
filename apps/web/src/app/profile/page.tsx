"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { http, HttpError } from "@/lib/http";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { SignInGate } from "@/components/SignInGate";
import { toast } from "@/components/ui/toaster";
import { JournalButton, Paper, Washi, journalButtonClass } from "@/components/journal";
import { cn } from "@/lib/utils";
import { indicatorClass, useSlidingIndicator } from "@/lib/motion";
import { formatPrice, getTestPackError, isPhoneDevice, resumeCreditCheckout } from "@/lib/credits";
import { AlipayQrDialog, type AlipayQrPayment } from "@/components/AlipayQrDialog";
import { getCreatorHref, getCreatorName, type CreatorRef } from "@/lib/creators";
import { MySubscriptions } from "@/components/MySubscriptions";
import { MiniProgramLogin } from "@/components/MiniProgramLogin";
import { MyFeedback } from "@/components/MyFeedback";
import { MyDisplayName, MyUserId, MyUsername, useMyAccount } from "@/components/MyUsername";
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

const TEXT_LINK = "tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep";
/** A number in Fredoka: credits, views, counts */
const NUM = "font-round font-semibold tabular-nums text-ink";
/** A route inside a sheet: a 1.5px ink-lined slip, not a card inside a card */
const ROUTE_ROW =
  "group min-h-11 rounded-card border-[1.5px] border-ink/20 bg-paper p-4 flex items-center justify-between gap-3 transition-colors hover:border-ink hover:bg-butter/10 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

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
  const { isAuthenticated, isLoading, user, getToken } = useAuth();
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const myAccount = useMyAccount();
  // Auth0 sets the name to the email for password sign-ups; that is not a name
  const sessionName = user?.name && !user.name.includes("@") ? user.name : "";
  const headerName = myAccount.account?.displayName || myAccount.account?.providerName || sessionName;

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
        token = await getToken();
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
  }, [isAuthenticated, getToken]);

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
        toast.error(
          getTestPackError(err, isZh) ??
            (isZh ? "无法打开支付页面，请稍后重试" : "Could not open checkout, please try again")
        );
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
      <div className="j-mat min-h-screen py-6 sm:py-8 px-3 sm:px-6 lg:px-8" role="status" aria-label={isZh ? "正在加载个人中心" : "Loading your profile"}>
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="j-paper p-6 sm:p-8 flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-ink/10 flex-shrink-0 animate-pulse motion-reduce:animate-none" />
            <div className="flex-1 space-y-2.5">
              <div className="h-6 w-40 rounded bg-ink/10 animate-pulse motion-reduce:animate-none" />
              <div className="h-3.5 w-56 max-w-full rounded bg-ink/5" />
              <div className="h-3.5 w-28 rounded bg-ink/5" />
            </div>
          </div>
          <div className="h-14 rounded-card border-[1.5px] border-dashed border-ink/25 bg-paper/60" />
          <div className="j-paper shadow-card p-5 sm:p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 rounded-card border-[1.5px] border-dashed border-ink/15" />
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
    <div className="j-mat min-h-screen py-6 sm:py-8 px-3 sm:px-6 lg:px-8 pb-16">
      <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8">
        {/* User Profile Header Sheet */}
        <Paper className="px-5 pt-8 pb-6 sm:px-8 sm:pt-9 sm:pb-7">
          <Washi pattern="stripe" className="-top-3 left-10 w-28 -rotate-3" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              {user?.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.picture}
                  alt=""
                  className="w-16 h-16 rounded-full border-[1.5px] border-ink object-cover flex-shrink-0"
                />
              ) : (
                // Same as the account pill: a peach disc with the initial in Fredoka, written in ink
                <div
                  aria-hidden="true"
                  className="w-16 h-16 rounded-full border-[1.5px] border-ink bg-peach text-ink flex items-center justify-center font-round font-semibold text-2xl flex-shrink-0"
                >
                  {headerName.charAt(0).toUpperCase() || "U"}
                </div>
              )}
              <div className="min-w-0">
                <MyDisplayName
                  account={myAccount.account}
                  loadFailed={myAccount.loadFailed}
                  fallbackName={sessionName}
                  isZh={isZh}
                  onSaved={myAccount.setAccount}
                />
                {user?.email && <p className="text-xs sm:text-sm text-ink-muted truncate mt-0.5">{user.email}</p>}
                <MyUsername
                  account={myAccount.account}
                  loadFailed={myAccount.loadFailed}
                  onRetry={myAccount.reload}
                  onSaved={myAccount.setAccount}
                  isZh={isZh}
                />
                <MyUserId uid={myAccount.account?.uid} isZh={isZh} />
              </div>
            </div>

            {/* My routes and Access codes are already in the main navigation */}
            <div className="flex flex-wrap items-center gap-2">
              {user?.sub && (
                <Link href={getCreatorHref({ id: user.sub })} className={journalButtonClass("paper", "md", "px-4 text-sm")}>
                  <UserRound className="w-4 h-4" aria-hidden="true" />
                  {isZh ? "我的创作者主页" : "My creator page"}
                </Link>
              )}
              <Link href="/credits" className={journalButtonClass("paper", "md", "px-4 text-sm")}>
                <Coins className="w-4 h-4 text-peach-deep" aria-hidden="true" />
                {isZh ? "购买积分" : "Buy credits"}
              </Link>
            </div>
          </div>

          {/* Creator summary: what a creator checks before making codes */}
          {creator && (creator.summary.totalGuides > 0 || creator.balance > 0) && (
            <dl className="mt-5 pt-4 border-t-[1.5px] border-dashed border-ink/15 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm">
              <div className="flex items-baseline gap-1.5">
                <dt className="text-ink-soft">{isZh ? "积分" : "Credits"}</dt>
                <dd className={NUM}>{creator.balance}</dd>
              </div>
              {creator.summary.totalGuides > 0 && (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="text-ink-soft">{isZh ? "路线浏览" : "Route views"}</dt>
                    <dd className={NUM}>{creator.summary.totalViews}</dd>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="text-ink-soft">{isZh ? "未用的分享码" : "Unused codes"}</dt>
                    <dd className={NUM}>
                      {creator.summary.totalUnusedCodes + (creator.subscription?.unusedCodes || 0)}
                    </dd>
                  </div>
                  <Link href="/creator" className={cn(TEXT_LINK, "sm:ml-auto inline-flex items-center gap-1")}>
                    {isZh ? "管理分享码" : "Manage codes"}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </>
              )}
            </dl>
          )}
        </Paper>

        {/* Navigation Tabs: a strip of paper; the highlighter block slides to the chosen record */}
        <div
          ref={tabRowRef}
          role="tablist"
          aria-label={isZh ? "个人记录" : "Your records"}
          className="j-paper shadow-card rounded-card relative isolate grid grid-cols-3 gap-1 p-1.5"
        >
          <span
            ref={tabBlockRef}
            aria-hidden="true"
            className={cn(indicatorClass, "rounded-control border-2 border-ink bg-butter/50")}
          />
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
                  "relative z-[1] min-h-11 px-1.5 sm:px-2 rounded-control text-xs sm:text-sm flex items-center justify-center gap-1 sm:gap-1.5 transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
                  active ? "font-bold text-ink" : "font-medium text-ink-soft hover:text-ink"
                )}
              >
                <Icon className="w-4 h-4 hidden sm:block" aria-hidden="true" />
                <span className="truncate">{isZh ? tab.labelZh : tab.labelEn}</span>
                <span className={cn("font-round font-semibold text-xs tabular-nums", active ? "text-ink" : "text-ink-muted")}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Purchase Orders */}
        {activeTab === "orders" && (
          <Paper role="tabpanel" id="profile-panel-orders" aria-labelledby="profile-tab-orders" className="p-5 sm:p-7">
            {orders.length === 0 ? (
              <div className="text-center py-10 space-y-3">
                <Receipt className="w-10 h-10 text-mint-deep/70 mx-auto" aria-hidden="true" />
                <p className="text-sm text-ink-soft">
                  {isZh ? "还没有积分订单。兑换的路线在「兑换和收藏」里。" : "No credit orders yet. Redeemed routes are under Library."}
                </p>
                <Link href="/credits" className={journalButtonClass("paper")}>
                  {isZh ? "去购买积分" : "Buy credits"}
                </Link>
              </div>
            ) : (
              <ul className="divide-y-[1.5px] divide-dashed divide-ink/15 stagger-in">
                {orders.map((order) => {
                  const isPaid = order.status === "paid";
                  const canResume = order.status === "pending" &&
                    (order.channel === "creem" || order.channel === "alipay") &&
                    Boolean(order.credits);
                  const busy = resumingId !== null || deletingId === order.id;
                  const armed = armedDeleteId === order.id;
                  return (
                    <li
                      key={order.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-ink text-sm truncate">
                            {order.credits
                              ? isZh
                                ? `${order.credits} 积分`
                                : `${order.credits} credits`
                              : order.subscribedCreator
                              ? `${isZh ? "阅读订阅" : "Subscription"} · ${getCreatorName(order.subscribedCreator, isZh)}`
                              : order.guideName}
                          </span>
                          {/* Paid: deep mint (done). Pending: butter-deep warning, written in ink */}
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 text-micro font-bold px-2 py-0.5 rounded-code border-[1.5px]",
                              isPaid
                                ? "border-mint-deep/60 bg-mint/10 text-mint-deep"
                                : "border-butter-deep bg-butter/25 text-ink"
                            )}
                          >
                            {isPaid ? (
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Clock className="w-3 h-3" aria-hidden="true" />
                            )}
                            {isPaid ? (isZh ? "已支付" : "Paid") : isZh ? "待支付" : "Pending"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
                          <span>
                            {isZh ? "订单号 " : "Order "}
                            <span className="font-round font-medium tabular-nums text-ink-soft" translate="no">
                              {order.orderNumber}
                            </span>
                          </span>
                          <span className="tabular-nums">{formatTime(order.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 flex-shrink-0">
                        <span className="font-round font-semibold text-lg text-ink tabular-nums">
                          {formatPrice({ cny: order.totalPrice, usd: order.totalPriceUsd }, isZh)}
                        </span>
                        {canResume && (
                          <>
                            {/* First click arms the delete: it turns into the deep-peach danger button */}
                            <JournalButton
                              variant={armed ? "danger" : "ghost"}
                              className="px-3 text-sm"
                              disabled={busy}
                              onClick={() => handleDeleteOrder(order)}
                              aria-label={
                                armed
                                  ? isZh
                                    ? `再点一次确认删除订单 ${order.orderNumber}`
                                    : `Click again to remove order ${order.orderNumber}`
                                  : isZh
                                  ? `删除订单 ${order.orderNumber}`
                                  : `Remove order ${order.orderNumber}`
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              {armed ? (isZh ? "确认删除" : "Confirm") : isZh ? "删除" : "Remove"}
                            </JournalButton>
                            <JournalButton
                              variant="primary"
                              className="px-4 text-sm"
                              disabled={busy}
                              onClick={() => handleResumePayment(order)}
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                              {isZh ? "继续支付" : "Pay now"}
                            </JournalButton>
                          </>
                        )}
                        {order.subscribedCreator && (
                          <Link href={getCreatorHref(order.subscribedCreator)} className={journalButtonClass("paper", "md", "px-3.5 text-sm")}>
                            {isZh ? "创作者主页" : "Creator page"}
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                        )}
                        {order.packetId && (
                          <Link href={`/travelPlans/${order.packetId}`} className={journalButtonClass("paper", "md", "px-3.5 text-sm")}>
                            {isZh ? "查看路线" : "Open"}
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Paper>
        )}

        {/* Tab 2: Unlocked & Favorited Guides */}
        {activeTab === "library" && (
          <div role="tabpanel" id="profile-panel-library" aria-labelledby="profile-tab-library" className="space-y-6">
            <MySubscriptions />
            <Paper className="shadow-card p-5 sm:p-7 space-y-4">
              <h2 className="font-display text-xl text-ink flex items-center gap-2">
                <BookmarkCheck className="w-5 h-5 text-mint-deep" aria-hidden="true" />
                {isZh ? "已兑换路线" : "Redeemed routes"}
                <span className={cn(NUM, "text-base")}>{purchasedGuides.length}</span>
              </h2>
              {purchasedGuides.length === 0 ? (
                <p className="text-sm text-ink-soft py-2">
                  {isZh ? "还没有兑换过路线。" : "No redeemed routes yet."}{" "}
                  <Link href="/travelPlans" className={TEXT_LINK}>
                    {isZh ? "去精选路线看看" : "Browse routes"}
                  </Link>
                </p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger-in">
                  {purchasedGuides.map((g) => (
                    <li key={g.id}>
                      <Link href={`/travelPlans/${g.id}`} className={ROUTE_ROW}>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-ink truncate">{g.name}</div>
                          <div className="text-xs text-ink-muted mt-0.5 truncate tabular-nums">
                            {!g.accessExpiresAt
                              ? formatTime(g.acquiredAt)
                              : new Date(g.accessExpiresAt).getTime() > Date.now()
                              ? `${isZh ? "1 日码有效至" : "1-day access until"} ${formatTime(g.accessExpiresAt)}`
                              : isZh
                              ? "1 日码已过期"
                              : "1-day access ended"}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-ink flex-shrink-0" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Paper>

            <Paper className="shadow-card p-5 sm:p-7 space-y-4">
              <h2 className="font-display text-xl text-ink flex items-center gap-2">
                <Heart className="w-5 h-5 text-peach-deep" aria-hidden="true" />
                {isZh ? "收藏的路线" : "Favorite routes"}
                <span className={cn(NUM, "text-base")}>{favoriteGuides.length}</span>
              </h2>
              {favoriteGuides.length === 0 ? (
                <p className="text-sm text-ink-soft py-2">
                  {isZh ? "还没有收藏的路线。" : "No favorites yet."}{" "}
                  <Link href="/travelPlans" className={TEXT_LINK}>
                    {isZh ? "去精选路线看看" : "Browse routes"}
                  </Link>
                </p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 stagger-in">
                  {favoriteGuides.map((g) => (
                    <li key={g.id}>
                      <Link href={`/travelPlans/${g.id}`} className={ROUTE_ROW}>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-ink truncate">{g.name}</div>
                          <div className="text-xs text-ink-muted mt-0.5 tabular-nums">{formatTime(g.favoritedAt)}</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-ink flex-shrink-0" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Paper>
          </div>
        )}

        {/* Tab 3: Clone History */}
        {activeTab === "clones" && (
          <Paper role="tabpanel" id="profile-panel-clones" aria-labelledby="profile-tab-clones" className="p-5 sm:p-7">
            {cloneLogs.length === 0 ? (
              <div className="text-center py-10 space-y-3">
                <Route className="w-10 h-10 text-mint-deep/70 mx-auto" aria-hidden="true" />
                <p className="text-sm text-ink-soft max-w-md mx-auto leading-relaxed">
                  {isZh
                    ? "还没有保存的路线。兑换永久卡或保存免费路线后，会出现在这里，也会出现在「我的路线」里。"
                    : "No saved routes yet. Redeem a permanent code or save a free route and it shows up here and in My routes."}
                </p>
                <Link href="/travelPlans" className={journalButtonClass("paper")}>
                  {isZh ? "去精选路线看看" : "Browse routes"}
                </Link>
              </div>
            ) : (
              <ul className="divide-y-[1.5px] divide-dashed divide-ink/15 stagger-in">
                {cloneLogs.map((log) => (
                  <li
                    key={log.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-ink truncate">
                          {stripCopySuffix(log.clonedPacketName)}
                        </span>
                        <span className="text-micro px-2 py-0.5 rounded-code border-[1.5px] border-dashed border-ink/35 text-ink-soft font-semibold">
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
                      <p className="text-xs text-ink-muted">
                        {isZh ? "原路线：" : "Source: "}
                        <span className="text-ink-soft font-medium">{log.sourcePacketName}</span>
                        <span className="mx-2 text-ink/30" aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatTime(log.createdAt)}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                      <Link href={`/packets/${log.clonedPacketId}/view`} className={journalButtonClass("paper", "md", "px-3.5 text-sm")}>
                        {isZh ? "查看" : "Open"}
                      </Link>
                      <Link href={`/createTravelPlan?packetId=${log.clonedPacketId}`} className={journalButtonClass("paper", "md", "px-3.5 text-sm")}>
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        {isZh ? "编辑" : "Edit"}
                      </Link>
                      {log.sourceType === "marketplace" && (
                        <Link href={`/travelPlans/${log.sourcePacketId}`} className={journalButtonClass("ghost", "md", "px-3.5 text-sm")}>
                          {isZh ? "看原路线" : "Original"}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Paper>
        )}

        {/* Feedback sent from the site bar or account menu, with the status an admin gave it */}
        <MiniProgramLogin account={myAccount.account} isZh={isZh} onSaved={myAccount.setAccount} />
        <MyFeedback />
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
