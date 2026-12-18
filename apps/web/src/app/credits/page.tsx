"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { getCodeTypeName, getPassDescription, type PassType } from "@/lib/access";
import {
  formatPrice,
  getPackCopy,
  isPhoneDevice,
  paysWithAlipay,
  startCreditCheckout,
  syncCreditOrder,
  type CreditPack,
  type CreditStore,
  type CreditTransaction,
} from "@/lib/credits";
import { AlipayQrDialog, type AlipayQrPayment } from "@/components/AlipayQrDialog";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageGuide } from "@/components/PageGuide";
import { CheckoutProgress, useCheckoutStage } from "@/components/CheckoutProgress";
import { KeyRound, Loader2, Sparkles } from "lucide-react";
import { PASS_TYPES, PASS_TYPE_ICONS } from "@/lib/passTypeIcons";
import { AI_QUOTA_CHANGED_EVENT, exchangeCreditsForAiPoints, fetchAiQuota, type AiQuota } from "@/lib/aiQuota";

interface CreditAccount {
  balance: number;
  transactions: CreditTransaction[];
}

const AI_EXCHANGE_OPTIONS = [1, 5, 10];
/** How long the "click again to confirm" state waits before it lets go */
const CONFIRM_TIMEOUT_MS = 5000;

export default function CreditsPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [store, setStore] = useState<CreditStore | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [account, setAccount] = useState<CreditAccount | null>(null);
  const [accountFailed, setAccountFailed] = useState(false);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [checkoutStage, setCheckoutStage] = useCheckoutStage();
  const [alipayQr, setAlipayQr] = useState<AlipayQrPayment | null>(null);
  const payWithAlipay = paysWithAlipay(store, isZh);
  const canBuy = Boolean(store?.creemEnabled) || payWithAlipay;

  // Coming back from the payment page closes the progress dialog; the pack buttons follow it
  useEffect(() => {
    if (checkoutStage === null) setBuyingPackId(null);
  }, [checkoutStage]);
  const [aiQuota, setAiQuota] = useState<AiQuota | null>(null);
  const [exchanging, setExchanging] = useState<number | null>(null);
  /** Exchange amount waiting for its confirming second click */
  const [pendingExchange, setPendingExchange] = useState<number | null>(null);
  const handledReturnRef = useRef(false);

  // A confirm left armed would spend credits on a much later, unrelated click
  useEffect(() => {
    if (pendingExchange === null) return;
    const timer = setTimeout(() => setPendingExchange(null), CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pendingExchange]);

  const ensureToken = useCallback(async () => {
    if (useAuthStore.getState().token) return;
    useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
  }, [getAccessTokenSilently]);

  const loadStore = useCallback(async () => {
    try {
      setStoreFailed(false);
      const res = await http.get<{ data: CreditStore }>("/api/credits/packs", { requiresAuth: false });
      setStore(res.data);
      if (!res.data.creemEnabled) {
        console.warn("Credit purchases are off. Missing on the backend:", res.data.missingConfig);
      }
      if (res.data.alipayEnabled === false) {
        console.warn("Alipay is off. Missing on the backend:", res.data.alipayMissingConfig);
      }
    } catch (err) {
      console.error("Failed to load credit packs:", err);
      setStoreFailed(true);
    }
  }, []);

  const loadAccount = useCallback(async () => {
    try {
      setAccountFailed(false);
      await ensureToken();
      const res = await http.get<{ data: CreditAccount }>("/api/credits/me");
      setAccount(res.data);
    } catch (err) {
      console.error("Failed to load credits:", err);
      setAccountFailed(true);
    }
  }, [ensureToken]);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  const loadAiQuota = useCallback(async () => {
    try {
      await ensureToken();
      setAiQuota(await fetchAiQuota());
    } catch (err) {
      console.warn("Failed to load AI allowance:", err);
    }
  }, [ensureToken]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      loadAccount();
      loadAiQuota();
    }
  }, [isLoading, isAuthenticated, loadAccount, loadAiQuota]);

  useEffect(() => {
    window.addEventListener(AI_QUOTA_CHANGED_EVENT, loadAiQuota);
    return () => window.removeEventListener(AI_QUOTA_CHANGED_EVENT, loadAiQuota);
  }, [loadAiQuota]);

  const handleExchange = async (credits: number) => {
    if (!isAuthenticated) {
      signIn();
      return;
    }
    if (pendingExchange !== credits) {
      setPendingExchange(credits);
      return;
    }
    setPendingExchange(null);
    setExchanging(credits);
    try {
      await ensureToken();
      const result = await exchangeCreditsForAiPoints(credits);
      toast.success(isZh ? `已兑换 ${result.pointsAdded} AI 点数` : `Added ${result.pointsAdded} AI points`);
      await loadAccount();
    } catch (err) {
      console.error("AI points exchange failed:", err);
      toast.error(
        err instanceof HttpError && err.status === 402
          ? isZh
            ? "积分不足，请先购买积分"
            : "Not enough credits. Buy credits first"
          : isZh
          ? "兑换失败，积分未扣除"
          : "Exchange failed. No credits were used"
      );
    } finally {
      setExchanging(null);
    }
  };

  useEffect(() => {
    if (isLoading || !isAuthenticated || handledReturnRef.current) return;
    handledReturnRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("paid") !== "1") return;
    const returnedOrderId = Number(params.get("order"));

    window.history.replaceState({}, "", window.location.pathname);
    toast.success(
      isZh ? "支付已提交，积分通常几秒内到账" : "Payment submitted. Credits usually arrive within seconds"
    );
    // Back from Alipay: ask the backend to check the order now, in case its notify is late
    if (Number.isInteger(returnedOrderId) && returnedOrderId > 0) {
      ensureToken()
        .then(() => syncCreditOrder(returnedOrderId))
        .then(loadAccount)
        .catch((err) => console.warn("Could not check the returned order:", err));
    }
    // Credits are granted by the payment webhook, which can land after the redirect
    [3000, 8000, 20000].forEach((delay) => setTimeout(loadAccount, delay));
  }, [isLoading, isAuthenticated, loadAccount, ensureToken, isZh]);

  const signIn = () =>
    loginWithRedirect({
      appState: { returnTo: "/credits" },
      authorizationParams: { ui_locales: getAuth0UiLocale(language) },
    });

  const handleBuy = async (pack: CreditPack) => {
    if (!isAuthenticated) {
      signIn();
      return;
    }
    setBuyingPackId(pack.id);
    setCheckoutStage("creating");
    try {
      await ensureToken();
      // The backend picks Alipay (Chinese pages) or Creem, in this page's language
      const result = await startCreditCheckout(pack.id, language);
      if (result.provider === "alipay" && (!isPhoneDevice() || !result.url) && result.qrcodeUrl) {
        setCheckoutStage(null);
        setAlipayQr({
          orderId: result.orderId,
          qrcodeUrl: result.qrcodeUrl,
          credits: pack.credits,
          priceCny: result.priceCny,
        });
        return;
      }
      setCheckoutStage("opening");
      window.location.href = result.url;
    } catch (err) {
      console.error("Failed to create checkout:", err);
      setCheckoutStage(null);
      toast.error(isZh ? "无法创建订单，请稍后重试" : "Could not start checkout, please try again");
      setBuyingPackId(null);
    }
  };

  const txLabel = (tx: CreditTransaction) => {
    if (tx.txType === "credit_pack_purchase") return isZh ? "购买积分" : "Credits purchased";
    if (tx.txType === "credit_unification") {
      return isZh ? "永久卡额度折算为积分" : "Permanent-code balance converted";
    }
    if (tx.txType === "ai_exchange") return isZh ? "兑换 AI 点数" : "AI points added";
    if (tx.txType === "batch_code_mint") {
      const pass = getCodeTypeName(tx.passType as PassType, isZh);
      return isZh ? `生成分享码 · ${pass}` : `Codes generated · ${pass}`;
    }
    // Grants, refunds and admin top-ups have no label of their own yet
    return tx.delta > 0 ? (isZh ? "积分调整（增加）" : "Credit adjustment (added)") : isZh ? "积分调整（扣除）" : "Credit adjustment (used)";
  };

  const minExchange = Math.min(...AI_EXCHANGE_OPTIONS);
  const cannotAffordExchange = isAuthenticated && account !== null && account.balance < minExchange;
  const balanceLoading = (isLoading || isAuthenticated) && !account && !accountFailed;

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">{isZh ? "购买积分" : "Buy credits"}</h1>
            <p className="text-sm text-gray-600 mt-1">
              {isZh ? "积分一次购买，永不过期。" : "Credits never expire."}
            </p>
          </div>
          <Link
            href="/creator"
            className="tap-area inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline underline-offset-2"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            {isZh ? "分享码管理" : "Access codes"}
          </Link>
        </header>

        <section
          aria-labelledby="balance-heading"
          className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6 grid gap-5 grid-cols-2 items-start"
        >
          <div>
            <h2 id="balance-heading" className="text-sm font-semibold text-gray-700">
              {isZh ? "我的积分" : "Your credits"}
            </h2>
            {!isLoading && !isAuthenticated ? (
              <Button onClick={signIn} variant="outline" className="rounded-xl mt-2 h-11">
                {isZh ? "登录后查看" : "Sign in to view"}
              </Button>
            ) : accountFailed && !account ? (
              <Button onClick={loadAccount} variant="outline" className="rounded-xl mt-2 h-11">
                {isZh ? "加载失败，重试" : "Could not load. Try again"}
              </Button>
            ) : balanceLoading ? (
              <span
                role="status"
                aria-label={isZh ? "正在加载积分" : "Loading credits"}
                className="mt-2 block h-10 w-20 rounded-lg bg-gray-100 animate-pulse motion-reduce:animate-none"
              />
            ) : (
              <p className="text-4xl font-extrabold text-gray-900 mt-1 tabular-nums" aria-live="polite">
                {account?.balance ?? 0}
              </p>
            )}
          </div>
          <div className="text-sm text-gray-600 border-l border-gray-100 pl-5 sm:pl-6">
            <h2 className="font-semibold text-gray-700">{isZh ? "AI 点数" : "AI points"}</h2>
            {aiQuota ? (
              <>
                <p className="text-2xl font-extrabold text-gray-900 tabular-nums mt-0.5">{aiQuota.points}</p>
                <p className="text-xs text-gray-500 mt-1">
                  {isZh
                    ? `今日免费对话剩余 ${aiQuota.freeLeft}/${aiQuota.freeDaily} 次`
                    : `${aiQuota.freeLeft}/${aiQuota.freeDaily} free AI chats left today`}
                </p>
              </>
            ) : isAuthenticated ? (
              <span aria-hidden="true" className="mt-2 block h-8 w-16 rounded-lg bg-gray-100 animate-pulse motion-reduce:animate-none" />
            ) : (
              <p className="text-xs text-gray-500 mt-1">{isZh ? "登录后显示" : "Shown after signing in"}</p>
            )}
          </div>
        </section>

        <section aria-labelledby="packs-heading" className="scroll-mt-20">
          <h2 id="packs-heading" className="text-lg font-bold text-gray-900">
            {isZh ? "选择积分包" : "Choose a pack"}
          </h2>
          {!store ? (
            <div className="py-12 flex justify-center">
              {storeFailed ? (
                <Button variant="outline" className="rounded-xl" onClick={loadStore}>
                  {isZh ? "加载失败，重试" : "Could not load. Try again"}
                </Button>
              ) : (
                <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
              )}
            </div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {store.packs.map((pack) => {
                  const price = formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, isZh);
                  const checkoutUsd = formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, false);
                  const copy = getPackCopy(pack, isZh);
                  return (
                    <div
                      key={pack.id}
                      className={cn(
                        "rounded-3xl bg-white border p-4 sm:p-5 flex flex-col",
                        pack.featured ? "border-2 border-brand-500 shadow-lg" : "border-gray-200 shadow-sm"
                      )}
                    >
                      {copy && (
                        <div className="mb-3">
                          <p className="text-sm font-bold text-gray-900">{copy.name}</p>
                          <p
                            className={cn(
                              "mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                              pack.featured ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700"
                            )}
                          >
                            {copy.tag}
                          </p>
                        </div>
                      )}
                      <p className="text-2xl font-extrabold text-gray-900 tabular-nums">
                        {pack.credits}
                        <span className="text-sm font-medium text-gray-500 ml-1.5">
                          {isZh ? "积分" : "credits"}
                        </span>
                      </p>
                      <p className="text-lg font-bold text-brand-700 mt-1 tabular-nums">{price}</p>
                      {/* Creem charges in USD, so its CNY figure is only a reference; Alipay charges the CNY price */}
                      {isZh && !payWithAlipay && (
                        <p className="text-xs text-gray-600 tabular-nums">结账约 {checkoutUsd}</p>
                      )}
                      <p className="text-xs text-gray-500 mt-1 mb-4">
                        {isZh
                          ? `可生成 ${Math.floor(pack.credits / store.codeCosts["1day"])} 个 1 日码${
                              pack.credits >= store.codeCosts.permanent
                                ? `，或 ${Math.floor(pack.credits / store.codeCosts.permanent)} 张永久卡`
                                : ""
                            }`
                          : `Makes ${Math.floor(pack.credits / store.codeCosts["1day"])} 1-day codes${
                              pack.credits >= store.codeCosts.permanent
                                ? ` or ${Math.floor(pack.credits / store.codeCosts.permanent)} permanent codes`
                                : ""
                            }`}
                      </p>
                      <Button
                        disabled={!canBuy || buyingPackId !== null || isLoading}
                        onClick={() => handleBuy(pack)}
                        aria-label={
                          isZh
                            ? payWithAlipay
                              ? `用支付宝购买 ${pack.credits} 积分，${price}`
                              : `购买 ${pack.credits} 积分，${price}，结账约 ${checkoutUsd}`
                            : `Buy ${pack.credits} credits for ${price}`
                        }
                        variant={pack.featured ? "default" : "outline"}
                        className={cn(
                          "w-full h-11 mt-auto rounded-xl font-bold",
                          pack.featured
                            ? "bg-brand-600 hover:bg-brand-700 text-white"
                            : "border-brand-200 text-brand-700 hover:bg-brand-50"
                        )}
                      >
                        {buyingPackId === pack.id && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                        {isZh ? "购买" : "Buy"}
                      </Button>
                    </div>
                  );
                })}
              </div>
              {payWithAlipay ? (
                <p className="mt-3 text-xs text-gray-500">
                  使用支付宝付款，按人民币标价实付。电脑上会弹出二维码，用手机支付宝扫码；手机上直接跳到支付宝。需要用国际信用卡付款时，把页面切换到英文再购买。
                </p>
              ) : (
                <p className="mt-3 text-xs text-gray-500">
                  {isZh
                    ? "结账页以美元收款，人民币价格按参考汇率折算，实付以结账页为准。支持支付宝和国际信用卡。"
                    : "Prices are charged in USD at checkout. Alipay and major cards accepted."}
                </p>
              )}
              {isZh && !payWithAlipay && store.creemEnabled && (
                <p className="mt-1.5 text-xs text-gray-600">
                  跳转后核对信息，点「Continue to payment」（继续付款），下一步可以选 Alipay 扫码付款。
                </p>
              )}
              <p className="mt-3 text-xs text-gray-500">
                {payWithAlipay
                  ? "付款或积分问题请联系 "
                  : store.creemEnabled
                  ? isZh
                    ? "支付由 Creem 处理，实付金额以结账页为准。付款或积分问题请联系 "
                    : "Payments are processed by Creem. The checkout page shows the final amount. For help, contact "
                  : isZh
                  ? "在线购买暂未开放，如需积分请联系 "
                  : "Online purchase is not available yet. For credits, contact "}
                <a href="mailto:l2025y@foxmail.com" className="font-semibold text-brand-700 hover:underline">
                  l2025y@foxmail.com
                </a>
              </p>
            </>
          )}
        </section>

        <PageGuide page="credits" />

        <section aria-labelledby="uses-heading">
          <h2 id="uses-heading" className="text-lg font-bold text-gray-900">
            {isZh ? "积分可以用来" : "What credits are for"}
          </h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
            <div className="rounded-3xl bg-white border border-gray-200 p-4 sm:p-5">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-brand-600" aria-hidden="true" />
                {isZh ? "生成分享码" : "Make access codes"}
              </h3>
              <ul className="mt-2 divide-y divide-gray-100">
                {PASS_TYPES.map((type) => {
                  const Icon = PASS_TYPE_ICONS[type];
                  const cost = store?.codeCosts[type];
                  return (
                    <li key={type} className="py-2.5 flex items-start gap-3">
                      <Icon className="w-4 h-4 mt-0.5 text-brand-600 flex-shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline justify-between gap-3">
                          <span className="text-sm font-semibold text-gray-900">{getCodeTypeName(type, isZh)}</span>
                          {cost !== undefined && (
                            <span className="text-sm font-bold text-brand-700 whitespace-nowrap tabular-nums">
                              {isZh ? `${cost} 积分 / 个` : `${cost} ${cost === 1 ? "credit" : "credits"} each`}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                          {getPassDescription(type, isZh, "creator")}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-gray-600 leading-relaxed">
                {isZh
                  ? "生成的码可以发给读者，也可以在分享码管理里输入对方用户名直接授权，每次用掉一个同类型的码。"
                  : "Send codes to readers, or grant access by username in Access codes; each grant uses one code of that type."}{" "}
                <Link
                  href="/creator#grants-heading"
                  className="tap-area font-semibold text-brand-700 hover:underline underline-offset-2"
                >
                  {isZh ? "去授权" : "Grant access"}
                </Link>
              </p>
            </div>

            <div className="rounded-3xl bg-white border border-gray-200 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  {isZh ? "AI 行程规划" : "AI trip planning"}
                </h3>
                <span className="text-sm font-bold text-brand-700 whitespace-nowrap">
                  {isZh
                    ? `1 积分 = ${aiQuota?.pointsPerCredit ?? 1000} AI 点数`
                    : `1 credit = ${aiQuota?.pointsPerCredit ?? 1000} AI points`}
                </span>
              </div>
              <p className="text-sm text-gray-600 mt-1.5">
                {isZh
                  ? `每天 ${aiQuota?.freeDaily ?? 3} 次免费对话，当天有效、不累计。用完后按每次对话的实际用量扣 AI 点数，简单问答通常只要几个点。`
                  : `${aiQuota?.freeDaily ?? 3} free chats every day; unused ones do not carry over. After that each chat uses AI points based on how much it does; a simple question usually takes a few points.`}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                {AI_EXCHANGE_OPTIONS.map((credits) => (
                  <Button
                    key={credits}
                    variant="outline"
                    disabled={
                      exchanging !== null ||
                      isLoading ||
                      (isAuthenticated && account !== null && account.balance < credits)
                    }
                    onClick={() => handleExchange(credits)}
                    // Moving away lets go of the armed confirm, like the timeout does
                    onBlur={() => setPendingExchange((pending) => (pending === credits ? null : pending))}
                    className={cn(
                      "h-11 rounded-xl text-sm",
                      pendingExchange === credits
                        ? "bg-brand-600 hover:bg-brand-700 text-white border-brand-600"
                        : "border-brand-300 text-brand-700 hover:bg-brand-50"
                    )}
                  >
                    {exchanging === credits && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                    {pendingExchange === credits
                      ? isZh
                        ? `确认扣除 ${credits} 积分`
                        : `Confirm: use ${credits} credit${credits > 1 ? "s" : ""}`
                      : isZh
                      ? `用 ${credits} 积分兑换 ${credits * (aiQuota?.pointsPerCredit ?? 1000)} 点`
                      : `${credits} credit${credits > 1 ? "s" : ""} → ${credits * (aiQuota?.pointsPerCredit ?? 1000)} points`}
                  </Button>
                ))}
              </div>
              {cannotAffordExchange ? (
                <p className="text-xs text-amber-800 mt-2">
                  {isZh ? "积分不足，至少需要 1 积分。" : "Not enough credits; you need at least 1."}{" "}
                  <a href="#packs-heading" className="tap-area font-semibold text-brand-700 hover:underline underline-offset-2">
                    {isZh ? "购买积分" : "Buy credits"}
                  </a>
                </p>
              ) : (
                account !== null &&
                AI_EXCHANGE_OPTIONS.some((credits) => account.balance < credits) && (
                  <p className="text-xs text-gray-500 mt-2">
                    {isZh
                      ? `你有 ${account.balance} 积分，超过余额的选项暂不可用。`
                      : `You have ${account.balance} credits; larger options are unavailable.`}
                  </p>
                )
              )}
              {pendingExchange !== null && (
                <p className="text-xs text-gray-600 mt-2" role="status">
                  {isZh
                    ? "5 秒内再点一次确认。兑换后积分不能退回，AI 点数也不会过期。"
                    : "Click again within 5 seconds to confirm. Credits cannot be returned after the exchange; AI points do not expire."}{" "}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPendingExchange(null)}
                    className="tap-area font-semibold text-brand-700 hover:underline"
                  >
                    {isZh ? "取消" : "Cancel"}
                  </button>
                </p>
              )}
            </div>
          </div>
        </section>

        {account && (
          <section
            aria-labelledby="history-heading"
            className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6"
          >
            <h2 id="history-heading" className="text-lg font-bold text-gray-900">
              {isZh ? "积分记录" : "Credit history"}
            </h2>
            {account.transactions.length === 0 ? (
              <p className="text-sm text-gray-500 mt-3">
                {account.balance > 0
                  ? isZh
                    ? "你现在的积分来自早期赠送或额度折算，那时还没有逐笔记录。之后的购买和使用都会记在这里。"
                    : "Your current credits came from an early gift or a balance conversion, before entries were recorded. Purchases and uses show here from now on."
                  : isZh
                  ? "还没有记录"
                  : "No activity yet"}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-100 max-h-96 overflow-y-auto">
                {account.transactions.map((tx) => (
                  <li key={tx.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{txLabel(tx)}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {new Date(tx.createdAt).toLocaleString(isZh ? "zh-CN" : "en-US")}
                      </p>
                    </div>
                    <span
                      className={cn("font-bold flex-shrink-0 tabular-nums", tx.delta > 0 ? "text-brand-700" : "text-gray-700")}
                    >
                      {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
      <CheckoutProgress stage={checkoutStage} isZh={isZh} provider={payWithAlipay ? "alipay" : "creem"} />
      <AlipayQrDialog
        payment={alipayQr}
        isZh={isZh}
        onPaid={() => {
          toast.success(isZh ? "付款成功，积分已到账" : "Paid. Your credits have been added");
          loadAccount();
        }}
        onClose={() => {
          setAlipayQr(null);
          setBuyingPackId(null);
        }}
      />
    </div>
  );
}
