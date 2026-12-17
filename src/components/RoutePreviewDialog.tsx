"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { Loader2, MessageCircle, Star } from "lucide-react";
import { http } from "@/lib/http";
import { getRedeemedHref, getRedeemEntryHref, getRedeemErrorMessage, redeemCode } from "@/lib/redeem";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { CreatorLink } from "@/components/CreatorLink";
import type { CreatorRef } from "@/lib/creators";
import { plural } from "@/lib/plural";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { RedeemForm } from "@/components/RedeemForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface RoutePreview {
  id: number;
  name: string;
  description?: string;
  days: number;
  places: number;
  redeemedCount: number;
  creatorContact?: string;
  creator?: CreatorRef | null;
  isLocked: boolean;
}

interface RouteReview {
  id: number;
  userName: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
}

interface RouteExtras {
  reviews: RouteReview[];
  reviewCount: number;
  avgRating: number;
  creatorProfile?: { displayName?: string; contactInfo?: string } | null;
}

interface RoutePreviewDialogProps {
  route: RoutePreview | null;
  onClose: () => void;
}

// Public information about a route: reviews and creator contact, never the stops themselves
export function RoutePreviewDialog({ route, onClose }: RoutePreviewDialogProps) {
  const router = useRouter();
  const { isAuthenticated, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [extras, setExtras] = useState<RouteExtras | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  const routeId = route?.id;
  useEffect(() => {
    if (!routeId) return;
    let cancelled = false;
    setExtras(null);
    setLoadFailed(false);
    setCode("");
    setError(null);
    http
      .get<{ data: RouteExtras }>(`/api/marketplace/${routeId}/extras`, { requiresAuth: false, optionalAuth: true })
      .then((res) => !cancelled && setExtras(res.data))
      .catch((err) => {
        console.error("Failed to load route reviews:", err);
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [routeId]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!route || !trimmed) return;
    if (!isAuthenticated) {
      loginWithRedirect({
        appState: { returnTo: getRedeemEntryHref(trimmed) },
        authorizationParams: { ui_locales: getAuth0UiLocale(language) },
      });
      return;
    }
    setRedeeming(true);
    setError(null);
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      const result = await redeemCode(trimmed, route.id);
      toast.success(isZh ? "兑换成功" : "Code redeemed");
      onClose();
      router.push(getRedeemedHref(result));
    } catch (err) {
      console.error("Failed to redeem code:", err);
      setError(getRedeemErrorMessage(err, isZh));
    } finally {
      setRedeeming(false);
    }
  };

  const contact = route?.creatorContact || extras?.creatorProfile?.contactInfo;

  return (
    <Dialog open={Boolean(route)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md rounded-2xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto"
        // On touch screens focusing the code box pops the keyboard over the preview; let the reader look first
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-base font-bold pr-6 break-words">{route?.name}</DialogTitle>
        </DialogHeader>

        {route && (
          <div className="space-y-4">
            <p className="text-xs text-gray-500">
              {isZh
                ? `${route.days} 天 · ${route.places} 站${route.redeemedCount > 0 ? ` · ${route.redeemedCount} 人已兑换` : ""}`
                : `${plural(route.days, "day")} · ${plural(route.places, "stop")}${route.redeemedCount > 0 ? ` · ${route.redeemedCount} redeemed` : ""}`}
            </p>
            <CreatorLink creator={route.creator} className="text-sm max-w-full" />
            {route.description && (
              <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-wrap">{route.description}</p>
            )}

            {contact && (
              <div className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-900">
                <MessageCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span className="break-all">
                  {isZh ? "联系创作者：" : "Contact the creator: "}
                  <span className="font-semibold select-all">{contact}</span>
                </span>
              </div>
            )}
            {!contact && <ContactLoginPrompt className="text-sm" />}

            {route.isLocked && (
              <RedeemForm
                id="route-code"
                value={code}
                onValueChange={(next) => {
                  setCode(next);
                  setError(null);
                }}
                onSubmit={handleRedeem}
                submitting={redeeming}
                disabled={!code.trim()}
                error={error}
                signedIn={isAuthenticated}
                className="rounded-2xl border border-brand-100 bg-brand-50/60 p-3.5"
              />
            )}

            <section>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
                <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                {isZh ? "旅行者评价" : "Traveler reviews"}
                {extras && extras.reviewCount > 0 && (
                  <span className="font-medium text-gray-500">
                    {extras.avgRating.toFixed(1)} ({extras.reviewCount})
                  </span>
                )}
              </h3>
              {loadFailed ? (
                <p className="text-sm text-red-600 py-3">
                  {isZh ? "评价加载失败，请稍后重试" : "Could not load reviews, please try again"}
                </p>
              ) : !extras ? (
                <div className="py-5 flex justify-center">
                  <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
                </div>
              ) : extras.reviews.length === 0 ? (
                <p className="text-sm text-gray-500 py-3">{isZh ? "还没有评价" : "No reviews yet"}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {extras.reviews.map((review) => (
                    <li key={review.id} className="py-3">
                      <div className="flex items-center justify-between gap-3 text-xs text-gray-500">
                        <span className="font-semibold text-gray-800 truncate">
                          {review.userName || (isZh ? "旅行者" : "Traveler")}
                        </span>
                        <span className="flex-shrink-0">
                          ★ {review.rating} · {new Date(review.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                        </span>
                      </div>
                      {review.comment && (
                        <p className="text-sm text-gray-700 mt-1 leading-relaxed break-words">{review.comment}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Link
              href={`/travelPlans/${route.id}`}
              className="block text-center text-sm font-semibold text-brand-700 hover:underline"
            >
              {isZh ? "打开路线页面" : "Open route page"}
            </Link>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
