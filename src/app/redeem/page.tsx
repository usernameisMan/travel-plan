"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { CheckCircle2, KeyRound, Loader2, Navigation } from "lucide-react";
import { getRedeemedHref, getRedeemErrorMessage, redeemCode, type RedeemResult } from "@/lib/redeem";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Set when the user presses Redeem while signed out, so the redemption finishes after login.
// A code in the URL alone never redeems by itself.
const PENDING_CODE_KEY = "ppg-pending-redeem";

export default function RedeemPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const resumedRef = useRef(false);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("code");
    if (fromUrl) setCode(fromUrl.trim().toUpperCase());
  }, []);

  const submit = useCallback(
    async (rawCode: string) => {
      setSubmitting(true);
      setError(null);
      try {
        if (!useAuthStore.getState().token) {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        }
        setResult(await redeemCode(rawCode));
      } catch (err) {
        console.error("Failed to redeem code:", err);
        setError(getRedeemErrorMessage(err, isZh));
      } finally {
        setSubmitting(false);
      }
    },
    [getAccessTokenSilently, isZh]
  );

  useEffect(() => {
    if (isLoading || !isAuthenticated || resumedRef.current) return;
    const pending = sessionStorage.getItem(PENDING_CODE_KEY);
    if (!pending) return;
    resumedRef.current = true;
    sessionStorage.removeItem(PENDING_CODE_KEY);
    setCode(pending);
    submit(pending);
  }, [isLoading, isAuthenticated, submit]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError(isZh ? "请输入兑换码" : "Enter your code");
      return;
    }
    if (!isAuthenticated) {
      sessionStorage.setItem(PENDING_CODE_KEY, trimmed);
      loginWithRedirect({
        appState: { returnTo: `/redeem?code=${encodeURIComponent(trimmed)}` },
        authorizationParams: { ui_locales: getAuth0UiLocale(language) },
      });
      return;
    }
    submit(trimmed);
  };

  if (result) {
    const isPermanent = result.passType === "permanent";
    const expiry = result.accessExpiresAt
      ? new Date(result.accessExpiresAt).toLocaleString(isZh ? "zh-CN" : "en-US")
      : "";
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
        <div
          role="status"
          className="w-full max-w-md rounded-3xl bg-white border border-purple-100 shadow-xl p-8 text-center animate-in fade-in zoom-in-95 duration-300"
        >
          <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
          <h1 className="text-2xl font-extrabold text-gray-900 mt-4">{isZh ? "兑换成功" : "Code redeemed"}</h1>
          <p className="text-base font-semibold text-gray-800 mt-2 break-words">{result.guideName}</p>
          <p className="text-sm text-gray-500 mt-2 leading-relaxed">
            {isPermanent
              ? isZh
                ? "完整路线已永久保存到你的账号，作者之后的修改不会影响它。"
                : "The full route is saved to your account for good, even if the creator changes the original."
              : isZh
              ? `访问有效期至 ${expiry}`
              : `You have access until ${expiry}`}
          </p>
          <Link href={getRedeemedHref(result)} className="block mt-6">
            <Button className="w-full h-11 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white border-0 font-bold">
              <Navigation className="w-4 h-4 mr-2" />
              {isZh ? "查看地图并开始导航" : "Open map & navigate"}
            </Button>
          </Link>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setCode("");
            }}
            className="mt-4 text-sm font-medium text-purple-700 hover:underline"
          >
            {isZh ? "再兑换一个" : "Redeem another code"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white border border-purple-100 shadow-xl p-6 sm:p-8">
        <KeyRound className="w-10 h-10 text-purple-600" />
        <h1 className="text-2xl font-extrabold text-gray-900 mt-4">
          {isZh ? "凭码解锁路线" : "Unlock a route with a code"}
        </h1>
        <p className="text-sm text-gray-500 mt-2 leading-relaxed">
          {isZh
            ? "输入创作者给你的分享码，即可查看完整地图、站点和导航。每个码只能使用一次。"
            : "Enter the code from the creator to open the full map, stops and navigation. Each code works once."}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <label htmlFor="redeem-code" className="block text-sm font-semibold text-gray-700">
            {isZh ? "兑换码" : "Code"}
          </label>
          <Input
            id="redeem-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError(null);
            }}
            placeholder="PPG-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "redeem-error" : undefined}
            className="h-12 rounded-xl font-mono text-base tracking-wider uppercase"
          />
          {error && (
            <p id="redeem-error" role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <Button
            type="submit"
            disabled={submitting || isLoading}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white border-0 font-bold"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
            {isAuthenticated || isLoading
              ? isZh
                ? "立即兑换"
                : "Redeem"
              : isZh
              ? "登录并兑换"
              : "Sign in and redeem"}
          </Button>
        </form>

        <dl className="mt-6 pt-5 border-t border-gray-100 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="font-semibold text-gray-800">{isZh ? "1 日码" : "1-day code"}</dt>
            <dd className="text-gray-500 text-right">{isZh ? "兑换后 24 小时内可查看" : "View for 24 hours after redeeming"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="font-semibold text-gray-800">{isZh ? "永久卡" : "Permanent code"}</dt>
            <dd className="text-gray-500 text-right">{isZh ? "路线永久保存到你的账号" : "Saved to your account for good"}</dd>
          </div>
        </dl>

        <p className="mt-5 text-sm text-gray-500">
          {isZh ? "还没有码？" : "No code yet?"}{" "}
          <Link href="/travelPlans" className="font-semibold text-purple-700 hover:underline">
            {isZh ? "到精选路线联系创作者" : "Find a creator in Routes"}
          </Link>
        </p>
      </div>
    </div>
  );
}
