"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { http, HttpError } from "@/lib/http";
import { getCodeTypeName, getPassDescription, type PassType } from "@/lib/access";
import {
  formatPrice,
  getPackCopy,
  getTestPack,
  getTestPackError,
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
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { JournalButton, Paper, Washi } from "@/components/journal";
import { cn } from "@/lib/utils";
import { PageGuide } from "@/components/PageGuide";
import { CreatorProtectionNote } from "@/components/CreatorProtectionNote";
import { InviteCard } from "@/components/InviteFriends";
import { PackQuantityDialog } from "@/components/PackQuantityDialog";
import { CheckoutProgress, useCheckoutStage } from "@/components/CheckoutProgress";
import { KeyRound, Sparkles } from "lucide-react";
import { PASS_TYPES, PASS_TYPE_ICONS } from "@/lib/passTypeIcons";
import { AI_QUOTA_CHANGED_EVENT, exchangeCreditsForAiPoints, fetchAiQuota, type AiQuota } from "@/lib/aiQuota";

interface CreditAccount {
  balance: number;
  transactions: CreditTransaction[];
  /** This account already made the ¥0.01 test purchase; older backends do not send it */
  testPackUsed?: boolean;
}

const AI_EXCHANGE_OPTIONS = [1, 5, 10];
const TEXT_LINK = "tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep";
/** Warning note: butter-deep line on a butter wash, written in ink (light inks never carry text) */
const WARNING_NOTE = "rounded-card border-[1.5px] border-butter-deep bg-butter/25 px-3 py-2 text-xs text-ink leading-relaxed";

/** A number written in Fredoka inside running text */
function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("font-round font-semibold tabular-nums text-ink", className)}>{children}</span>;
}

/** How long the "click again to confirm" state waits before it lets go */
const CONFIRM_TIMEOUT_MS = 5000;

export default function CreditsPage() {
  const { isAuthenticated, isLoading, getToken, login } = useAuth();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [store, setStore] = useState<CreditStore | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [account, setAccount] = useState<CreditAccount | null>(null);
  const [accountFailed, setAccountFailed] = useState(false);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  /** Pack whose quantity is being chosen, before any order exists */
  const [quantityPack, setQuantityPack] = useState<CreditPack | null>(null);
  const [checkoutStage, setCheckoutStage] = useCheckoutStage();
  const [alipayQr, setAlipayQr] = useState<AlipayQrPayment | null>(null);
  const payWithAlipay = paysWithAlipay(store, isZh);
  const testPack = getTestPack(store, isZh);
  // Credits one 7-day pass uses; a backend from before the 7-day pass does not send it
  const passCost = store?.codeCosts["7day"] || 1;
  const maxPacks = store?.maxPacksPerOrder ?? 1;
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
    useAuthStore.getState().setToken(await getToken());
  }, [getToken]);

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
    login({ returnTo: "/credits" });

  /** Asks how many packs first; a backend that sells one at a time goes straight to checkout */
  const chooseQuantity = (pack: CreditPack) => {
    if (isAuthenticated && maxPacks > 1) setQuantityPack(pack);
    else handleBuy(pack);
  };

  const handleBuy = async (pack: Pick<CreditPack, "id" | "credits">, quantity = 1) => {
    if (!isAuthenticated) {
      signIn();
      return;
    }
    setBuyingPackId(pack.id);
    setCheckoutStage("creating");
    try {
      await ensureToken();
      // The backend picks Alipay (Chinese pages) or Creem, in this page's language
      const result = await startCreditCheckout(pack.id, language, quantity);
      if (result.provider === "alipay" && (!isPhoneDevice() || !result.url) && result.qrcodeUrl) {
        setCheckoutStage(null);
        setAlipayQr({
          orderId: result.orderId,
          qrcodeUrl: result.qrcodeUrl,
          credits: pack.credits * quantity,
          priceCny: result.priceCny,
        });
        return;
      }
      setCheckoutStage("opening");
      window.location.href = result.url;
    } catch (err) {
      console.error("Failed to create checkout:", err);
      setCheckoutStage(null);
      toast.error(
        getTestPackError(err, isZh) ??
          (isZh ? "无法创建订单，请稍后重试" : "Could not start checkout, please try again")
      );
      setBuyingPackId(null);
    }
  };

  const txLabel = (tx: CreditTransaction) => {
    if (tx.txType === "credit_pack_purchase") return isZh ? "购买积分" : "Credits purchased";
    if (tx.txType === "credit_unification") {
      return isZh ? "永久卡额度折算为积分" : "Permanent-code balance converted";
    }
    if (tx.txType === "ai_exchange") return isZh ? "兑换 AI 点数" : "AI points added";
    if (tx.txType === "referral_reward") return isZh ? "邀请奖励" : "Invite reward";
    if (tx.txType === "batch_code_mint") {
      const pass = getCodeTypeName(tx.passType as PassType, isZh);
      return isZh ? `开通访问权限 · ${pass}` : `Passes created · ${pass}`;
    }
    // Grants, refunds and admin top-ups have no label of their own yet
    return tx.delta > 0 ? (isZh ? "积分调整（增加）" : "Credit adjustment (added)") : isZh ? "积分调整（扣除）" : "Credit adjustment (used)";
  };

  const minExchange = Math.min(...AI_EXCHANGE_OPTIONS);
  const cannotAffordExchange = isAuthenticated && account !== null && account.balance < minExchange;
  const balanceLoading = (isLoading || isAuthenticated) && !account && !accountFailed;

  return (
    <div className="j-mat w-full min-h-screen pb-16">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8 sm:space-y-10">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl leading-tight text-ink">{isZh ? "购买积分" : "Buy credits"}</h1>
            <p className="text-sm text-ink-soft mt-1">
              {isZh
                ? "自用免费，私密分享与 AI 额度按需使用。积分一次购买，永不过期。"
                : "Free for your own trips; pay only for private sharing and AI, as you need them. Credits never expire."}
            </p>
          </div>
          <Link href="/creator" className={cn(TEXT_LINK, "inline-flex items-center gap-1.5 text-sm")}>
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            {isZh ? "分享码管理" : "Access codes"}
          </Link>
        </header>

        <section
          aria-labelledby="balance-heading"
          className="j-paper px-5 pt-7 pb-5 sm:px-7 sm:pt-8 sm:pb-6 grid gap-5 grid-cols-2 items-start"
        >
          <Washi pattern="stripe" className="-top-3 left-8 w-24 -rotate-3" />
          <div>
            <h2 id="balance-heading" className="text-sm font-bold text-ink-soft">
              {isZh ? "我的积分" : "Your credits"}
            </h2>
            {!isLoading && !isAuthenticated ? (
              <JournalButton variant="paper" onClick={signIn} className="mt-2">
                {isZh ? "登录后查看" : "Sign in to view"}
              </JournalButton>
            ) : accountFailed && !account ? (
              <JournalButton variant="paper" onClick={loadAccount} className="mt-2">
                {isZh ? "加载失败，重试" : "Could not load. Try again"}
              </JournalButton>
            ) : balanceLoading ? (
              <span
                role="status"
                aria-label={isZh ? "正在加载积分" : "Loading credits"}
                className="mt-2 block h-11 w-20 rounded-code bg-ink/10 animate-pulse motion-reduce:animate-none"
              />
            ) : (
              <p className="font-round font-semibold text-5xl text-ink mt-1 tabular-nums leading-none pt-1" aria-live="polite">
                {account?.balance ?? 0}
              </p>
            )}
          </div>
          <div className="text-sm text-ink-soft border-l-[1.5px] border-dashed border-ink/20 pl-5 sm:pl-6">
            <h2 className="font-bold text-ink-soft">{isZh ? "AI 点数" : "AI points"}</h2>
            {aiQuota ? (
              <>
                <p className="font-round font-semibold text-3xl text-ink tabular-nums mt-1 leading-none pt-1">{aiQuota.points}</p>
                <p className="text-xs text-ink-muted mt-2">
                  {isZh ? "今日免费对话剩余 " : ""}
                  <Num>
                    {aiQuota.freeLeft}/{aiQuota.freeDaily}
                  </Num>
                  {isZh ? " 次" : " free AI chats left today"}
                </p>
              </>
            ) : isAuthenticated ? (
              <span aria-hidden="true" className="mt-2 block h-8 w-16 rounded-code bg-ink/10 animate-pulse motion-reduce:animate-none" />
            ) : (
              <p className="text-xs text-ink-muted mt-1">{isZh ? "登录后显示" : "Shown after signing in"}</p>
            )}
          </div>
        </section>

        {/* The price sheet: warm paper, so it reads apart from the plain sheets around it */}
        <section aria-labelledby="packs-heading" className="j-paper bg-paper-warm px-4 py-6 sm:px-7 sm:py-7 scroll-mt-20">
          <Washi pattern="grid" className="-top-3 right-10 w-24 rotate-3" />
          <h2 id="packs-heading" className="font-display text-2xl text-ink">
            {isZh ? "选择积分包" : "Choose a pack"}
          </h2>
          {/* Why paying beats selling a file (#192) */}
          <CreatorProtectionNote language={language} withWhyPay className="mt-3" />
          {!store ? (
            storeFailed ? (
              <div className="py-12 flex justify-center">
                <JournalButton variant="paper" onClick={loadStore}>
                  {isZh ? "加载失败，重试" : "Could not load. Try again"}
                </JournalButton>
              </div>
            ) : (
              // Dashed placeholders in the shape of the packs while the prices load
              <div
                role="status"
                aria-label={isZh ? "正在加载积分包" : "Loading packs"}
                className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
              >
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-56 rounded-card border-[1.5px] border-dashed border-ink/25 bg-paper/60 p-4 space-y-3">
                    <div className="h-4 w-16 rounded bg-ink/10 animate-pulse motion-reduce:animate-none" />
                    <div className="h-8 w-20 rounded bg-ink/10 animate-pulse motion-reduce:animate-none" />
                    <div className="h-5 w-14 rounded bg-ink/5" />
                  </div>
                ))}
              </div>
            )
          ) : (
            <>
              <ul className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {store.packs.map((pack) => {
                  const price = formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, isZh);
                  const checkoutUsd = formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, false);
                  const copy = getPackCopy(pack, isZh);
                  return (
                    <li
                      key={pack.id}
                      className={cn(
                        "relative rounded-card bg-paper border-ink p-4 sm:p-5 flex flex-col",
                        pack.featured ? "border-2 shadow-card" : "border-[1.5px]"
                      )}
                    >
                      {pack.featured && <Washi pattern="stripe" className="-top-3 left-1/2 w-16 -translate-x-1/2 -rotate-3" />}
                      {copy && (
                        <div className="mb-3">
                          <p className="text-sm font-bold text-ink">
                            {copy.name}
                            {pack.featured && (
                              <span className="ml-1.5 text-xs font-semibold text-peach-deep">{isZh ? "推荐" : "Recommended"}</span>
                            )}
                          </p>
                          <p
                            className={cn(
                              "mt-1.5 inline-block rounded-code border-[1.5px] px-2 py-0.5 text-xs font-semibold",
                              pack.featured
                                ? "border-peach-deep/60 bg-peach/10 text-peach-deep"
                                : "border-dashed border-ink/30 text-ink-soft"
                            )}
                          >
                            {copy.tag}
                          </p>
                        </div>
                      )}
                      <p className="text-ink">
                        <span className="font-round font-semibold text-3xl tabular-nums leading-none">{pack.credits}</span>
                        <span className="text-sm font-medium text-ink-muted ml-1.5">
                          {isZh ? "积分" : "credits"}
                        </span>
                      </p>
                      <p className="font-round font-semibold text-xl text-peach-deep mt-1.5 tabular-nums">{price}</p>
                      {/* Creem charges in USD, so its CNY figure is only a reference; Alipay charges the CNY price */}
                      {isZh && !payWithAlipay && (
                        <p className="text-xs text-ink-soft">
                          结账约 <span className="font-round tabular-nums">{checkoutUsd}</span>
                        </p>
                      )}
                      <p className="text-xs text-ink-muted mt-1.5 mb-4 leading-relaxed">
                        {isZh
                          ? `可开通 ${Math.floor(pack.credits / passCost)} 次 7 天私密访问权限，也可兑换 AI 点数`
                          : `Opens ${Math.floor(pack.credits / passCost)} 7-day private passes, or buys AI points`}
                      </p>
                      {/* The featured pack carries the page's one pressed key; the others are paper buttons */}
                      <JournalButton
                        variant={pack.featured ? "primary" : "paper"}
                        disabled={!canBuy || buyingPackId !== null || isLoading}
                        loading={buyingPackId === pack.id}
                        onClick={() => chooseQuantity(pack)}
                        aria-label={
                          isZh
                            ? payWithAlipay
                              ? `用支付宝购买 ${pack.credits} 积分，${price}`
                              : `购买 ${pack.credits} 积分，${price}，结账约 ${checkoutUsd}`
                            : `Buy ${pack.credits} credits for ${price}`
                        }
                        className={cn("w-full mt-auto", !pack.featured && "font-bold")}
                      >
                        {isZh ? "购买" : "Buy"}
                      </JournalButton>
                    </li>
                  );
                })}
              </ul>
              {/* Temporary ¥0.01 test purchase (travel-plan#242); only ever set on Chinese pages */}
              {testPack && (
                <div className="mt-4 rounded-card border-[1.5px] border-dashed border-ink/30 bg-paper p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-ink">
                      测试支付 <Num>{formatPrice({ cny: testPack.priceCny, usd: 0 }, true)}</Num>
                    </p>
                    <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                      用支付宝付 1 分钱走一遍支付流程，到账 <Num>{testPack.credits}</Num> 积分。每个账号只能付一次。
                    </p>
                  </div>
                  <JournalButton
                    variant="paper"
                    disabled={buyingPackId !== null || isLoading || Boolean(account?.testPackUsed)}
                    loading={buyingPackId === testPack.id}
                    onClick={() => handleBuy(testPack)}
                  >
                    {account?.testPackUsed ? "已付过" : "测试支付"}
                  </JournalButton>
                </div>
              )}
              {payWithAlipay ? (
                <p className="mt-4 text-xs text-ink-muted leading-relaxed">
                  使用支付宝付款，按人民币标价实付。电脑上会弹出二维码，用手机支付宝扫码；手机上直接跳到支付宝。需要用国际信用卡付款时，把页面切换到英文再购买。
                </p>
              ) : (
                <p className="mt-4 text-xs text-ink-muted leading-relaxed">
                  {isZh
                    ? "结账页以美元收款，人民币价格按参考汇率折算，实付以结账页为准。支持支付宝和国际信用卡。"
                    : "Prices are charged in USD at checkout. Alipay and major cards accepted."}
                </p>
              )}
              {isZh && !payWithAlipay && store.creemEnabled && (
                <p className="mt-1.5 text-xs text-ink-soft leading-relaxed">
                  跳转后核对信息，点「Continue to payment」（继续付款），下一步可以选 Alipay 扫码付款。
                </p>
              )}
              <p className="mt-3 text-xs text-ink-muted leading-relaxed">
                {payWithAlipay
                  ? "付款或积分问题请联系 "
                  : store.creemEnabled
                  ? isZh
                    ? "支付由 Creem 处理，实付金额以结账页为准。付款或积分问题请联系 "
                    : "Payments are processed by Creem. The checkout page shows the final amount. For help, contact "
                  : isZh
                  ? "在线购买暂未开放，如需积分请联系 "
                  : "Online purchase is not available yet. For credits, contact "}
                <a href="mailto:l2025y@foxmail.com" className={TEXT_LINK}>
                  l2025y@foxmail.com
                </a>
              </p>
            </>
          )}
        </section>

        {/* Invite friends for credits (#208) */}
        <InviteCard />

        <PageGuide page="credits" />

        <section aria-labelledby="uses-heading">
          {/* A section heading may sit on the mat (The Mat-and-Paper Rule); the lists below are on paper */}
          <h2 id="uses-heading" className="font-display text-2xl text-ink">
            {isZh ? "积分可以用来" : "What credits are for"}
          </h2>
          <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:items-start">
            <Paper className="shadow-card p-5 sm:p-6">
              <h3 className="font-bold text-ink flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-peach-deep" aria-hidden="true" />
                {isZh ? "开通 7 天私密访问权限" : "Open a 7-day private pass"}
              </h3>
              <ul className="mt-2 divide-y-[1.5px] divide-dashed divide-ink/15">
                {PASS_TYPES.map((type) => {
                  const Icon = PASS_TYPE_ICONS[type];
                  const cost = store?.codeCosts[type];
                  return (
                    <li key={type} className="py-3 flex items-start gap-3">
                      <Icon className="w-4 h-4 mt-0.5 text-mint-deep flex-shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline justify-between gap-3">
                          <span className="text-sm font-bold text-ink">{getCodeTypeName(type, isZh)}</span>
                          {cost !== undefined && (
                            <span className="text-sm text-ink-soft whitespace-nowrap">
                              <Num className="text-peach-deep">{cost}</Num>
                              {isZh ? " 积分 / 个" : ` ${cost === 1 ? "credit" : "credits"} each`}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-ink-soft mt-0.5 leading-relaxed">
                          {getPassDescription(type, isZh, "creator")}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-ink-soft leading-relaxed">
                {isZh
                  ? "点击生成「一次性专属邀请链接」发给读者，对方点开登录即可自动解锁 7 天查看与导航权限；也可在权限管理中按用户名直接添加。"
                  : "Create a one-time invite link and send it to a reader: they open it, sign in, and get 7 days to view and navigate the route. You can also add people by username under access management."}{" "}
                <Link href="/creator#grants-heading" className={TEXT_LINK}>
                  {isZh ? "去授权" : "Grant access"}
                </Link>
              </p>
            </Paper>

            <Paper className="shadow-card p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h3 className="font-bold text-ink flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-deep" aria-hidden="true" />
                  {isZh ? "AI 行程规划" : "AI trip planning"}
                </h3>
                <span className="text-sm text-ink-soft whitespace-nowrap">
                  <Num>1</Num>
                  {isZh ? " 积分 = " : " credit = "}
                  <Num>{aiQuota?.pointsPerCredit ?? 1000}</Num>
                  {isZh ? " AI 点数" : " AI points"}
                </span>
              </div>
              <p className="text-sm text-ink-soft mt-1.5 leading-relaxed">
                {isZh
                  ? `每天 ${aiQuota?.freeDaily ?? 3} 次免费对话，当天有效、不累计。用完后按每次对话的实际用量扣 AI 点数，1 积分可生成多份完整路线。`
                  : `${aiQuota?.freeDaily ?? 3} free chats every day; unused ones do not carry over. After that each chat uses AI points based on how much it actually does; 1 credit makes several complete routes.`}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                {AI_EXCHANGE_OPTIONS.map((credits) => (
                  <JournalButton
                    key={credits}
                    // Armed for its confirming click, it becomes the one action that spends credits
                    variant={pendingExchange === credits ? "primary" : "paper"}
                    disabled={
                      exchanging !== null ||
                      isLoading ||
                      (isAuthenticated && account !== null && account.balance < credits)
                    }
                    loading={exchanging === credits}
                    onClick={() => handleExchange(credits)}
                    // Moving away lets go of the armed confirm, like the timeout does
                    onBlur={() => setPendingExchange((pending) => (pending === credits ? null : pending))}
                    className="px-4 text-sm"
                  >
                    {pendingExchange === credits
                      ? isZh
                        ? `确认扣除 ${credits} 积分`
                        : `Confirm: use ${credits} credit${credits > 1 ? "s" : ""}`
                      : isZh
                      ? `用 ${credits} 积分兑换 ${credits * (aiQuota?.pointsPerCredit ?? 1000)} 点`
                      : `${credits} credit${credits > 1 ? "s" : ""} → ${credits * (aiQuota?.pointsPerCredit ?? 1000)} points`}
                  </JournalButton>
                ))}
              </div>
              {cannotAffordExchange ? (
                <p className={cn(WARNING_NOTE, "mt-3")}>
                  {isZh ? "积分不足，至少需要 1 积分。" : "Not enough credits; you need at least 1."}{" "}
                  <a href="#packs-heading" className="tap-area font-bold underline underline-offset-2">
                    {isZh ? "购买积分" : "Buy credits"}
                  </a>
                </p>
              ) : (
                account !== null &&
                AI_EXCHANGE_OPTIONS.some((credits) => account.balance < credits) && (
                  <p className="text-xs text-ink-muted mt-3">
                    {isZh ? "你有 " : "You have "}
                    <Num>{account.balance}</Num>
                    {isZh ? " 积分，超过余额的选项暂不可用。" : " credits; larger options are unavailable."}
                  </p>
                )
              )}
              {pendingExchange !== null && (
                <p className={cn(WARNING_NOTE, "mt-3")} role="status">
                  {isZh
                    ? "5 秒内再点一次确认。兑换后积分不能退回，AI 点数也不会过期。"
                    : "Click again within 5 seconds to confirm. Credits cannot be returned after the exchange; AI points do not expire."}{" "}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPendingExchange(null)}
                    className="tap-area font-bold underline underline-offset-2"
                  >
                    {isZh ? "取消" : "Cancel"}
                  </button>
                </p>
              )}
            </Paper>
          </div>
        </section>

        {account && (
          <section aria-labelledby="history-heading" className="j-paper p-5 sm:p-7">
            <h2 id="history-heading" className="font-display text-2xl text-ink">
              {isZh ? "积分记录" : "Credit history"}
            </h2>
            {account.transactions.length === 0 ? (
              <p className="text-sm text-ink-soft mt-3 leading-relaxed">
                {account.balance > 0
                  ? isZh
                    ? "你现在的积分来自早期赠送或额度折算，那时还没有逐笔记录。之后的购买和使用都会记在这里。"
                    : "Your current credits came from an early gift or a balance conversion, before entries were recorded. Purchases and uses show here from now on."
                  : isZh
                  ? "还没有记录"
                  : "No activity yet"}
              </p>
            ) : (
              <ul className="mt-2 divide-y-[1.5px] divide-dashed divide-ink/15 max-h-96 overflow-y-auto">
                {account.transactions.map((tx) => (
                  <li key={tx.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{txLabel(tx)}</p>
                      <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                        {new Date(tx.createdAt).toLocaleString(isZh ? "zh-CN" : "en-US")}
                      </p>
                    </div>
                    {/* Credits in are deep mint (good news); credits out stay in soft ink, not alarm red */}
                    <span
                      className={cn(
                        "font-round font-semibold text-base flex-shrink-0 tabular-nums",
                        tx.delta > 0 ? "text-mint-deep" : "text-ink-soft"
                      )}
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
      <PackQuantityDialog
        pack={quantityPack}
        max={maxPacks}
        isZh={isZh}
        showCheckoutUsd={isZh && !payWithAlipay}
        onClose={() => setQuantityPack(null)}
        onConfirm={(pack, quantity) => {
          setQuantityPack(null);
          handleBuy(pack, quantity);
        }}
      />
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
