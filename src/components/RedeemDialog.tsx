"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { CheckCircle2, KeyRound, Navigation } from "lucide-react";
import { getRedeemedHref, getRedeemErrorMessage, redeemCode, type RedeemResult } from "@/lib/redeem";
import { formatPassEnd } from "@/lib/access";
import { getCreatorName, type CreatorRef } from "@/lib/creators";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import { CodeTypeList, RedeemForm } from "@/components/RedeemForm";
import { NoCodeHelp } from "@/components/NoCodeHelp";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Set when a signed-out reader presses Redeem, so the redemption finishes after login.
// A code in the URL alone never redeems by itself.
const PENDING_CODE_KEY = "ppg-pending-redeem";

interface PendingRedeem {
  code: string;
  guideId?: number;
}

export function savePendingRedeem(code: string, guideId?: number) {
  sessionStorage.setItem(PENDING_CODE_KEY, JSON.stringify({ code, guideId } satisfies PendingRedeem));
}

/** Takes the code saved before login, if `accept` wants it; earlier versions stored the bare code */
export function takePendingRedeem(accept: (pending: PendingRedeem) => boolean = () => true): PendingRedeem | null {
  const raw = sessionStorage.getItem(PENDING_CODE_KEY);
  if (!raw) return null;
  let pending: PendingRedeem;
  try {
    const parsed = JSON.parse(raw);
    pending = typeof parsed === "object" && parsed?.code ? parsed : { code: String(raw) };
  } catch {
    pending = { code: raw };
  }
  if (!accept(pending)) return null;
  sessionStorage.removeItem(PENDING_CODE_KEY);
  return pending;
}

export interface RedeemTarget {
  id: number;
  name: string;
  creator?: CreatorRef | null;
  contact?: string | null;
}

interface RedeemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Redeeming for one route: its name in the title and the "no code yet?" help */
  guide?: RedeemTarget | null;
  initialCode?: string;
  /** Submit right away: a code saved before login */
  autoSubmit?: boolean;
  onRedeemed?: (result: RedeemResult) => void;
  /** On the route's own page the result is already behind the dialog: the button just closes it */
  closeOnDone?: boolean;
}

/**
 * The one place a reader redeems a share code: the Routes page button, a locked route's preview and
 * the route page all open this dialog, so the words, the code types and the success screen match.
 */
export function RedeemDialog({ open, onOpenChange, guide, initialCode = "", autoSubmit, onRedeemed, closeOnDone }: RedeemDialogProps) {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const onRedeemedRef = useRef(onRedeemed);
  onRedeemedRef.current = onRedeemed;
  const guideId = guide?.id;

  const submit = useCallback(
    async (rawCode: string) => {
      setSubmitting(true);
      setError(null);
      try {
        if (!useAuthStore.getState().token) {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        }
        const res = await redeemCode(rawCode, guideId);
        setResult(res);
        onRedeemedRef.current?.(res);
      } catch (err) {
        console.error("Failed to redeem code:", err);
        setError(getRedeemErrorMessage(err, isZh));
      } finally {
        setSubmitting(false);
      }
    },
    [getAccessTokenSilently, guideId, isZh]
  );

  // Fresh state every time the dialog opens
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    if (!open) {
      autoSubmittedRef.current = false;
      return;
    }
    setResult(null);
    setError(null);
    setCode(initialCode.trim().toUpperCase());
  }, [open, initialCode]);

  useEffect(() => {
    if (!open || !autoSubmit || autoSubmittedRef.current || isLoading || !isAuthenticated || !initialCode) return;
    autoSubmittedRef.current = true;
    submit(initialCode.trim().toUpperCase());
  }, [open, autoSubmit, isLoading, isAuthenticated, initialCode, submit]);

  const handleOpenChange = (next: boolean) => {
    // The answer has to be seen: it says whether the code was used up
    if (!next && submitting) return;
    onOpenChange(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError(isZh ? "请输入分享码" : "Enter your code");
      return;
    }
    if (!isAuthenticated) {
      savePendingRedeem(trimmed, guideId);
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
  const doneLabel = isSubscription ? (isZh ? "查看全部路线" : "See all routes") : isZh ? "查看地图并开始导航" : "Open map & navigate";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        {result ? (
          <div role="status" className="pt-4 text-center">
            <CheckCircle2 className="w-14 h-14 text-emerald-700 mx-auto" aria-hidden="true" />
            <DialogTitle className="text-xl font-bold text-gray-900 mt-4">{isZh ? "兑换成功" : "Code redeemed"}</DialogTitle>
            <p className="text-base font-semibold text-gray-800 mt-2 break-words">
              {isSubscription ? getCreatorName(result.creator, isZh) : result.guideName}
            </p>
            <DialogDescription className="text-sm text-gray-600 mt-2 leading-relaxed">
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
            </DialogDescription>
            {closeOnDone && !isSubscription ? (
              <Button onClick={() => onOpenChange(false)} className="mt-6 w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
                <Navigation className="w-4 h-4 mr-2" aria-hidden="true" />
                {doneLabel}
              </Button>
            ) : (
              // Closes the dialog too: on the creator's own page the link leads nowhere new
              <Button asChild className="mt-6 w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
                <Link href={getRedeemedHref(result)} onClick={() => onOpenChange(false)}>
                  <Navigation className="w-4 h-4 mr-2" aria-hidden="true" />
                  {doneLabel}
                </Link>
              </Button>
            )}
            {!guide && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setCode("");
                }}
                className="tap-area mt-4 text-sm font-medium text-brand-700 hover:underline"
              >
                {isZh ? "再兑换一个" : "Redeem another code"}
              </button>
            )}
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-start gap-2 text-base sm:text-lg font-bold text-left pr-6">
                <KeyRound className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <span className="break-words">
                  {guide?.name ? (isZh ? `解锁「${guide.name}」` : `Unlock "${guide.name}"`) : isZh ? "兑换分享码" : "Redeem a code"}
                </span>
              </DialogTitle>
              <DialogDescription className="text-sm text-gray-600 leading-relaxed text-left">
                {isZh
                  ? "输入创作者给你的分享码，查看完整地图、站点和导航。"
                  : "Enter the code from the creator to open the full map, stops and navigation."}
              </DialogDescription>
            </DialogHeader>

            <RedeemForm
              id="redeem-dialog-code"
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

            {guide?.name && <NoCodeHelp guide={guide} contact={guide.contact} align="left" />}
            <CodeTypeList className="pt-4 border-t border-gray-100" />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
