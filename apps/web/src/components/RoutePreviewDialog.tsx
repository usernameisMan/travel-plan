"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Loader2, MessageCircle, Star } from "lucide-react";
import { http } from "@/lib/http";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { CreatorLink } from "@/components/CreatorLink";
import type { CreatorRef } from "@/lib/creators";
import { plural } from "@/lib/plural";
import { useLanguageStore } from "@/store/languageStore";
import { JournalButton } from "@/components/journal";
import { RedeemDialog, type RedeemTarget } from "@/components/RedeemDialog";
import { StarRating } from "@/components/route-viewer/StarRating";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface RoutePreview {
  id: number;
  name: string;
  description?: string;
  days: number;
  places: number;
  isCodeGated: boolean;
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

// Public information about a route: reviews and creator contact, never the stops themselves.
// Redeeming hands over to the shared RedeemDialog, so every code entry looks the same.
export function RoutePreviewDialog({ route, onClose }: RoutePreviewDialogProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [extras, setExtras] = useState<RouteExtras | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [redeemTarget, setRedeemTarget] = useState<RedeemTarget | null>(null);

  const routeId = route?.id;
  useEffect(() => {
    if (!routeId) return;
    let cancelled = false;
    setExtras(null);
    setLoadFailed(false);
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

  const contact = route?.creatorContact || extras?.creatorProfile?.contactInfo;

  return (
    <>
    <Dialog open={Boolean(route)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto"
        // On touch screens focusing the code box pops the keyboard over the preview; let the reader look first
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 font-display text-[24px] font-normal leading-snug text-ink break-words">{route?.name}</DialogTitle>
        </DialogHeader>

        {route && (
          <div className="space-y-4">
            <p className="text-[13px] text-ink-muted tabular-nums">
              {isZh
                ? `${route.days} 天 · ${route.places} 站${route.isCodeGated ? ` · ${route.redeemedCount} 人已兑换` : ""}`
                : `${plural(route.days, "day")} · ${plural(route.places, "stop")}${route.isCodeGated ? ` · ${route.redeemedCount} redeemed` : ""}`}
            </p>
            <CreatorLink creator={route.creator} className="text-sm max-w-full" />
            {route.description && (
              <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap">{route.description}</p>
            )}

            {contact && (
              <div className="flex items-start gap-2 rounded-card border-[1.5px] border-dashed border-ink/30 bg-paper-warm px-3 py-2.5 text-sm text-ink-soft">
                <MessageCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-mint-deep" aria-hidden="true" />
                <span className="break-all">
                  {isZh ? "联系创作者：" : "Contact the creator: "}
                  <span className="font-semibold text-ink select-all">{contact}</span>
                </span>
              </div>
            )}
            {!contact && <ContactLoginPrompt className="text-sm" />}

            {route.isLocked && (
              <JournalButton
                variant="redeem"
                onClick={() => {
                  setRedeemTarget({ id: route.id, name: route.name, creator: route.creator, contact });
                  onClose();
                }}
                className="w-full"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {isZh ? "输入分享码" : "Enter a code"}
              </JournalButton>
            )}

            <section>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                <Star className="h-4 w-4 fill-butter text-butter-deep" aria-hidden="true" />
                {isZh ? "旅行者评价" : "Traveler reviews"}
                {extras && extras.reviewCount > 0 && (
                  <span className="font-round font-medium text-ink-muted tabular-nums">
                    {extras.avgRating.toFixed(1)} ({extras.reviewCount})
                  </span>
                )}
              </h3>
              {loadFailed ? (
                <p className="text-sm text-peach-deep py-3">
                  {isZh ? "评价加载失败，请稍后重试" : "Could not load reviews, please try again"}
                </p>
              ) : !extras ? (
                <div className="py-5 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-mint-deep" aria-hidden="true" />
                </div>
              ) : extras.reviews.length === 0 ? (
                <p className="text-sm text-ink-muted py-3">{isZh ? "还没有评价" : "No reviews yet"}</p>
              ) : (
                <ul className="divide-y-[1.5px] divide-dashed divide-ink/15">
                  {extras.reviews.map((review) => (
                    <li key={review.id} className="py-3">
                      <div className="flex items-center justify-between gap-3 text-xs text-ink-muted">
                        <span className="font-semibold text-ink truncate">
                          {review.userName || (isZh ? "旅行者" : "Traveler")}
                        </span>
                        <span className="flex-shrink-0 inline-flex items-center gap-1.5">
                          <StarRating rating={review.rating} isZh={isZh} />
                          {new Date(review.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                        </span>
                      </div>
                      {review.comment && (
                        <p className="text-sm text-ink-soft mt-1 leading-relaxed break-words">{review.comment}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Link
              href={`/travelPlans/${route.id}`}
              className="flex min-h-11 items-center justify-center text-sm font-semibold text-mint-deep underline-offset-2 hover:underline"
            >
              {isZh ? "打开路线页面" : "Open route page"}
            </Link>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <RedeemDialog open={Boolean(redeemTarget)} onOpenChange={(open) => !open && setRedeemTarget(null)} guide={redeemTarget} />
    </>
  );
}
