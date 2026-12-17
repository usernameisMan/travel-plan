"use client";

import React from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClampedText } from "@/components/ClampedText";
import { NoCodeHelp } from "@/components/NoCodeHelp";
import { CreatorLink } from "@/components/CreatorLink";
import { getCreatorHref, type CreatorRef } from "@/lib/creators";
import { getPassLabel, type PassType } from "@/lib/access";
import { dayCount, stopCount } from "@/components/route-viewer/format";
import { ReviewsPanel, type GuideReview } from "./ReviewsPanel";

interface Props {
  header: React.ReactNode;
  guide: {
    name: string;
    description?: string;
    days: number;
    totalStops: number;
    creator?: CreatorRef | null;
    passExpired: boolean;
    expiredPassType?: PassType | null;
  };
  /** Viewing their own route as a visitor */
  ownerPreview: boolean;
  contact?: string | null;
  creatorBio?: string;
  reviews: GuideReview[];
  avgRating: number;
  /** Readers whose pass ran out may still review */
  canReview: boolean;
  onSubmitReview: (rating: number, comment: string) => Promise<boolean>;
  onUnlock: () => void;
  isZh: boolean;
}

/**
 * A code-gated route before a code is redeemed. Zero preview: no map, no days, no stops, no place types.
 * The space goes to what helps the reader get a code: the steps, the creator and other readers' reviews.
 * One "Enter a code" button and one contact line per screen.
 */
export function LockedRouteView({ header, guide, ownerPreview, contact, creatorBio, reviews, avgRating, canReview, onSubmitReview, onUnlock, isZh }: Props) {
  const steps = isZh
    ? ["向创作者要一个分享码", "点「输入分享码」兑换", "打开完整地图、站点和导航"]
    : ["Get a code from the creator", "Press “Enter a code” and redeem it", "Open the full map, stops and navigation"];

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden">
      {header}
      <div
        className="flex-1 min-h-0 overflow-y-auto"
        style={{
          backgroundImage:
            "linear-gradient(rgba(4,101,160,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(4,101,160,0.06) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      >
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 grid gap-4 md:gap-6 md:grid-cols-2 items-start">
          {/* The gate: what this is and the one way in */}
          <section aria-labelledby="gate-title" className="rounded-2xl bg-white border border-gray-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="w-11 h-11 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 id="gate-title" className="text-lg font-bold text-gray-900 leading-snug">
                {guide.passExpired
                  ? isZh
                    ? `你的${getPassLabel(guide.expiredPassType || "1day", true)}已到期`
                    : `Your ${getPassLabel(guide.expiredPassType || "1day", false).toLowerCase()} access has ended`
                  : isZh
                  ? "兑换分享码后查看这条路线"
                  : "Redeem a code to open this route"}
              </h2>
              <p className="text-xs text-gray-600">
                {dayCount(guide.days, isZh)} · {stopCount(guide.totalStops, isZh)}
              </p>
            </div>
            {guide.description && <ClampedText text={guide.description} className="text-sm text-gray-700 leading-relaxed" />}
            <Button type="button" onClick={onUnlock} className="w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
              {ownerPreview ? (isZh ? "退出访客视角" : "Exit visitor preview") : isZh ? "输入分享码" : "Enter a code"}
            </Button>
            {ownerPreview ? (
              <p className="text-xs text-gray-600">
                {isZh ? "这是读者兑换前看到的样子：不显示地图和站点。" : "This is what readers see before redeeming: no map and no stops."}
              </p>
            ) : (
              <div className="pt-3 border-t border-gray-100 space-y-3">
                <h3 className="text-sm font-semibold text-gray-900">{isZh ? "怎么拿到分享码" : "How to get a code"}</h3>
                <ol className="space-y-2">
                  {steps.map((step, i) => (
                    <li key={step} className="flex items-start gap-2.5 text-sm text-gray-700">
                      <span
                        aria-hidden="true"
                        className="w-5 h-5 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5"
                      >
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
                <NoCodeHelp guide={guide} contact={contact} align="left" />
                {reviews.length > 0 && (
                  <a href="#route-reviews" className="inline-block text-sm font-semibold text-brand-700 hover:underline underline-offset-4">
                    {isZh ? `先看看评价（${reviews.length}）` : `Read reviews (${reviews.length})`}
                  </a>
                )}
              </div>
            )}
          </section>

          <div className="space-y-4 md:space-y-6">
            {/* The creator: who made it and where their free routes are */}
            {guide.creator?.id && (
              <section aria-label={isZh ? "创作者" : "Creator"} className="rounded-2xl bg-white border border-gray-200 p-4 sm:p-5 space-y-2">
                <CreatorLink creator={guide.creator} className="text-sm" />
                {creatorBio && <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{creatorBio}</p>}
                <Link href={getCreatorHref(guide.creator)} className="inline-block text-sm font-semibold text-brand-700 hover:underline underline-offset-4">
                  {isZh ? "看 TA 的全部路线，免费的排在前面" : "See all their routes, free ones first"}
                </Link>
              </section>
            )}

            <section id="route-reviews" className="rounded-2xl bg-white border border-gray-200 scroll-mt-4">
              <ReviewsPanel
                reviews={reviews}
                avgRating={avgRating}
                isZh={isZh}
                canReview={ownerPreview ? null : canReview}
                onSubmit={onSubmitReview}
              />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
