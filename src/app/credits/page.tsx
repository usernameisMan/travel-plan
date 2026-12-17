"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { getPassLabel, type PassType } from "@/lib/access";
import { formatPrice, getPackCopy, type CreditPack, type CreditStore, type CreditTransaction } from "@/lib/credits";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { KeyRound, Loader2 } from "lucide-react";

interface CreditAccount {
  balance: number;
  transactions: CreditTransaction[];
}

const PASS_TYPES: PassType[] = ["1day", "permanent", "creator_month"];

export default function CreditsPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [store, setStore] = useState<CreditStore | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [account, setAccount] = useState<CreditAccount | null>(null);
  const [accountFailed, setAccountFailed] = useState(false);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const handledReturnRef = useRef(false);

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

  useEffect(() => {
    if (!isLoading && isAuthenticated) loadAccount();
  }, [isLoading, isAuthenticated, loadAccount]);

  useEffect(() => {
    if (isLoading || !isAuthenticated || handledReturnRef.current) return;
    handledReturnRef.current = true;
    if (new URLSearchParams(window.location.search).get("paid") !== "1") return;

    window.history.replaceState({}, "", window.location.pathname);
    toast.success(
      isZh ? "支付已提交，积分通常几秒内到账" : "Payment submitted. Credits usually arrive within seconds"
    );
    // Credits are granted by the payment webhook, which can land after the redirect
    [3000, 8000, 20000].forEach((delay) => setTimeout(loadAccount, delay));
  }, [isLoading, isAuthenticated, loadAccount, isZh]);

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
    try {
      await ensureToken();
      // The backend prefills the buyer's email and opens Creem's checkout in this page's language
      const res = await http.post<{ data?: { url?: string } }>("/api/credits/creem-checkout", {
        packId: pack.id,
        locale: language,
      });
      if (!res.data?.url) throw new Error("Checkout URL missing");
      window.location.href = res.data.url;
    } catch (err) {
      console.error("Failed to create checkout:", err);
      toast.error(isZh ? "无法创建订单，请稍后重试" : "Could not start checkout, please try again");
      setBuyingPackId(null);
    }
  };

  const txLabel = (tx: CreditTransaction) => {
    if (tx.txType === "credit_pack_purchase") return isZh ? "购买积分" : "Credits purchased";
    if (tx.txType === "credit_unification") {
      return isZh ? "永久卡额度折算为积分" : "Permanent-card balance converted";
    }
    if (tx.txType === "batch_code_mint") {
      const pass = getPassLabel(tx.passType as PassType, isZh);
      return isZh ? `生成分享码 · ${pass}` : `Codes generated · ${pass}`;
    }
    return tx.txType;
  };

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-gray-900">{isZh ? "购买积分" : "Buy credits"}</h1>
            <p className="text-sm text-gray-600 mt-1.5">
              {isZh
                ? "积分用来为你的路线生成分享码，一次购买，永不过期。"
                : "Use credits to create access codes for your routes. Credits never expire."}
            </p>
          </div>
          <Link href="/creator">
            <Button variant="outline" className="rounded-xl">
              <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
              {isZh ? "管理分享码" : "Manage access codes"}
            </Button>
          </Link>
        </header>

        <section className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6 grid gap-5 sm:grid-cols-2 sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-gray-700">{isZh ? "我的积分" : "Your credits"}</h2>
            {!isLoading && !isAuthenticated ? (
              <Button onClick={signIn} variant="outline" className="rounded-xl mt-2">
                {isZh ? "登录后查看" : "Sign in to view"}
              </Button>
            ) : accountFailed && !account ? (
              <Button onClick={loadAccount} variant="outline" className="rounded-xl mt-2">
                {isZh ? "加载失败，重试" : "Could not load. Try again"}
              </Button>
            ) : (
              <p className="text-4xl font-extrabold text-gray-900 mt-1 tabular-nums" aria-live="polite">
                {account ? account.balance : "–"}
              </p>
            )}
          </div>
          {store && (
            <dl className="text-sm divide-y divide-gray-100 sm:border-l sm:border-gray-100 sm:pl-6">
              {PASS_TYPES.map((type) => (
                <div key={type} className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-gray-700">
                    <span className="font-semibold">{getPassLabel(type, isZh)}</span>
                    <span className="text-gray-500 ml-2">
                      {type === "1day"
                        ? isZh
                          ? "兑换后可查看 24 小时"
                          : "24 hours of access"
                        : type === "creator_month"
                        ? isZh
                          ? "30 天内可查看你的全部公开路线"
                          : "All your public routes for 30 days"
                        : isZh
                        ? "路线永久保存到对方账号"
                        : "Saved to their account for good"}
                    </span>
                  </dt>
                  <dd className="font-bold text-gray-900 whitespace-nowrap">
                    {isZh
                      ? `${store.codeCosts[type]} 积分 / 个`
                      : `${store.codeCosts[type]} ${store.codeCosts[type] === 1 ? "credit" : "credits"} each`}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section aria-labelledby="packs-heading">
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
                  const copy = getPackCopy(pack, store.packs, isZh);
                  return (
                    <div
                      key={pack.id}
                      className={cn(
                        "rounded-3xl bg-white border p-4 sm:p-5 flex flex-col",
                        pack.featured ? "border-2 border-brand-500 shadow-lg shadow-brand-100" : "border-gray-200"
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
                      <p className="text-2xl font-extrabold text-gray-900">
                        {pack.credits}
                        <span className="text-sm font-medium text-gray-500 ml-1.5">
                          {isZh ? "积分" : "credits"}
                        </span>
                      </p>
                      <p className="text-lg font-bold text-brand-700 mt-1 mb-4">{price}</p>
                      <Button
                        disabled={!store.creemEnabled || buyingPackId !== null || isLoading}
                        onClick={() => handleBuy(pack)}
                        aria-label={
                          isZh ? `购买 ${pack.credits} 积分，${price}` : `Buy ${pack.credits} credits for ${price}`
                        }
                        className="w-full mt-auto rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
                      >
                        {buyingPackId === pack.id && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                        {isZh ? "购买" : "Buy"}
                      </Button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {isZh
                  ? "结算时将按实时汇率折算，支持支付宝与国际信用卡"
                  : "Prices are charged in USD at checkout. Alipay and major cards accepted."}
              </p>
              {isZh && store.creemEnabled && (
                <p className="mt-1.5 text-xs text-gray-600">
                  支持支付宝 / 信用卡：跳转后确认信息并点击 Continue to payment，下一步即可选择 Alipay 扫码付款。
                </p>
              )}
              <p className="mt-3 text-xs text-gray-500">
                {store.creemEnabled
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

        {account && (
          <section
            aria-labelledby="history-heading"
            className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6"
          >
            <h2 id="history-heading" className="text-lg font-bold text-gray-900">
              {isZh ? "积分记录" : "Credit history"}
            </h2>
            {account.transactions.length === 0 ? (
              <p className="text-sm text-gray-500 mt-3">{isZh ? "还没有记录" : "No activity yet"}</p>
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
                      className={cn("font-bold flex-shrink-0", tx.delta > 0 ? "text-emerald-700" : "text-gray-700")}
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
    </div>
  );
}
