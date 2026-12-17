"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { CheckCircle2, KeyRound, Navigation } from "lucide-react";
import { getRedeemedHref, getRedeemErrorMessage, redeemCode, type RedeemResult } from "@/lib/redeem";
import { formatPassEnd } from "@/lib/access";
import { getCreatorName } from "@/lib/creators";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import { CodeTypeList, RedeemForm } from "@/components/RedeemForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Set when the user presses Redeem while signed out, so the redemption finishes after login.
// A code in the URL alone never redeems by itself.
const PENDING_CODE_KEY = "ppg-pending-redeem";

interface RedeemCodeButtonProps {
  /** Called after a code was accepted, so the page can show the new route */
  onRedeemed: () => void;
}

/** Redeems a share code in a dialog. Links made by getRedeemEntryHref open the dialog on arrival. */
export function RedeemCodeButton({ onRedeemed }: RedeemCodeButtonProps) {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const resumedRef = useRef(false);
  const onRedeemedRef = useRef(onRedeemed);
  onRedeemedRef.current = onRedeemed;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("redeem")) return;
    setCode((params.get("code") || "").trim().toUpperCase());
    setOpen(true);
    // Reloading the page should not open the dialog again
    window.history.replaceState(window.history.state, "", window.location.pathname);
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
        onRedeemedRef.current();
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
    setOpen(true);
    submit(pending);
  }, [isLoading, isAuthenticated, submit]);

  const reset = () => {
    setResult(null);
    setCode("");
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    // The answer has to be seen: it says whether the code was used up
    if (!next && submitting) return;
    if (next) reset();
    setOpen(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError(isZh ? "请输入分享码" : "Enter your code");
      return;
    }
    if (!isAuthenticated) {
      sessionStorage.setItem(PENDING_CODE_KEY, trimmed);
      loginWithRedirect({
        appState: { returnTo: window.location.pathname },
        authorizationParams: { ui_locales: getAuth0UiLocale(language) },
      });
      return;
    }
    submit(trimmed);
  };

  const isSubscription = result?.passType === "creator_month";
  const expiry = result?.accessExpiresAt ? formatPassEnd(result.accessExpiresAt, isZh) : "";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => handleOpenChange(true)}
        className="rounded-xl h-11 px-4 font-semibold bg-white border-brand-200 text-brand-700 hover:bg-brand-50 shrink-0"
      >
        <KeyRound className="w-4 h-4 mr-1.5" />
        {isZh ? "兑换分享码" : "Redeem a code"}
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
          {result ? (
            <div role="status" className="pt-4 text-center">
              <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
              <DialogTitle className="text-2xl font-extrabold text-gray-900 mt-4">
                {isZh ? "兑换成功" : "Code redeemed"}
              </DialogTitle>
              <p className="text-base font-semibold text-gray-800 mt-2 break-words">
                {isSubscription ? getCreatorName(result.creator, isZh) : result.guideName}
              </p>
              <p className="text-sm text-gray-500 mt-2 leading-relaxed">
                {isSubscription
                  ? isZh
                    ? `阅读订阅已生效，可查看这位创作者的全部公开路线，有效期至 ${expiry}`
                    : `Your subscription is active. Open all of this creator's public routes until ${expiry}`
                  : result.passType === "permanent"
                  ? isZh
                    ? "完整路线已永久保存到「我的旅行计划」，作者之后的修改不会影响它。"
                    : "The full route is saved to My plans for good, even if the creator changes the original."
                  : isZh
                  ? `已加入「我的旅行计划」，访问有效期至 ${expiry}`
                  : `Added to My plans. You have access until ${expiry}`}
              </p>
              {/* Closes the dialog too: on the creator's own page the link leads nowhere new */}
              <Link href={getRedeemedHref(result)} onClick={() => setOpen(false)} className="block mt-6">
                <Button className="w-full h-11 rounded-xl bg-brand-600 text-white border-0 font-bold">
                  <Navigation className="w-4 h-4 mr-2" />
                  {isSubscription
                    ? isZh
                      ? "查看全部路线"
                      : "See all routes"
                    : isZh
                    ? "查看地图并开始导航"
                    : "Open map & navigate"}
                </Button>
              </Link>
              <button
                type="button"
                onClick={reset}
                className="tap-area mt-4 text-sm font-medium text-brand-700 hover:underline"
              >
                {isZh ? "再兑换一个" : "Redeem another code"}
              </button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
                  <KeyRound className="w-5 h-5 text-brand-600" />
                  {isZh ? "兑换分享码" : "Redeem a code"}
                </DialogTitle>
              </DialogHeader>
              <p className="text-sm text-gray-500 leading-relaxed">
                {isZh
                  ? "输入创作者给你的分享码，查看完整地图、站点和导航。"
                  : "Enter the code from the creator to open the full map, stops and navigation."}
              </p>

              <RedeemForm
                id="redeem-code"
                layout="stacked"
                value={code}
                onValueChange={(next) => {
                  setCode(next);
                  setError(null);
                }}
                onSubmit={handleSubmit}
                submitting={submitting}
                disabled={isLoading}
                error={error}
                signedIn={isAuthenticated || isLoading}
              />

              <CodeTypeList className="pt-4 border-t border-gray-100" />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
