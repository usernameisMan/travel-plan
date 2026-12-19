"use client";

import React from "react";
import Link from "next/link";
import { InkDefs, INK, ARC_TOP, JournalButton, Washi } from "@/components/journal";
import { ClampedText } from "@/components/ClampedText";
import { NoCodeHelp } from "@/components/NoCodeHelp";
import { CreatorLink } from "@/components/CreatorLink";
import { getCreatorHref, type CreatorRef } from "@/lib/creators";
import { getPassLabel, type PassType } from "@/lib/access";
import { cn } from "@/lib/utils";
import { ReviewsPanel, type GuideReview } from "./ReviewsPanel";
import s from "./LockedRouteView.module.css";

interface Props {
  header: React.ReactNode;
  guide: {
    name: string;
    description?: string;
    /** Passed by the route page but never shown: the locked page reveals no route content (zero preview) */
    days: number;
    /** Never shown, see days */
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

/** A carved "not unlocked" stamp in peach ink, standing in for any picture of the route */
function LockedStamp({ expired, isZh }: { expired: boolean; isZh: boolean }) {
  const word = expired ? (isZh ? "已到期" : "EXPIRED") : isZh ? "未解锁" : "LOCKED";
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true" className={cn("h-28 w-28 flex-shrink-0 text-peach sm:h-32 sm:w-32", s.stamp)}>
      <g filter={INK} fill="none" stroke="currentColor">
        <circle cx="80" cy="80" r="72" strokeWidth="5" />
        <circle cx="80" cy="80" r="62" strokeWidth="1.6" fill="currentColor" fillOpacity=".07" />
        <text
          className={isZh ? "font-display" : "font-round"}
          fontSize={isZh ? 16 : 12}
          letterSpacing={isZh ? 4 : 2}
          fill="currentColor"
          stroke="none"
        >
          <textPath href={ARC_TOP} startOffset="50%" textAnchor="middle">
            {word}
          </textPath>
        </text>
        {/* Padlock */}
        <path d="M66 92 v-12 a14 14 0 0 1 28 0 v12" strokeWidth="5" strokeLinecap="round" />
        <rect x="58" y="90" width="44" height="34" rx="6" fill="currentColor" stroke="none" />
        <circle cx="80" cy="103" r="4.5" fill="#FFFDF9" stroke="none" />
        <path d="M80 106 v8" stroke="#FFFDF9" strokeWidth="3.4" strokeLinecap="round" />
        <text x="80" y="137" textAnchor="middle" className="font-round" fontSize="10" letterSpacing="2" fill="currentColor" stroke="none">
          · PPG ·
        </text>
      </g>
    </svg>
  );
}

/**
 * A code-gated route before a code is redeemed. Zero preview: no map, no days, no stop count, no place types.
 * The space goes to what helps the reader get a code: the steps, the creator and other readers' reviews.
 * One "Enter a code" button and one contact line per screen.
 */
export function LockedRouteView({ header, guide, ownerPreview, contact, creatorBio, reviews, avgRating, canReview, onSubmitReview, onUnlock, isZh }: Props) {
  const steps = isZh
    ? ["向创作者要一个分享码", "点「输入分享码」兑换", "打开完整地图、站点和导航"]
    : ["Get a code from the creator", "Press “Enter a code” and redeem it", "Open the full map, stops and navigation"];

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {header}
      <div className="j-mat flex-1 min-h-0 overflow-y-auto">
        <InkDefs />
        <div className="max-w-5xl mx-auto px-3 py-6 sm:p-6 lg:p-10 grid gap-6 md:gap-8 md:grid-cols-2 items-start">
          {/* The gate: what this is and the one way in */}
          <section aria-labelledby="gate-title" className="j-paper p-5 pt-7 sm:p-7 sm:pt-8 space-y-5 md:-rotate-[0.3deg]">
            <Washi pattern="grid" className="-top-3.5 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
            <div className="flex items-center gap-4">
              <LockedStamp expired={guide.passExpired} isZh={isZh} />
              <h2 id="gate-title" className="font-display text-[24px] leading-snug text-ink sm:text-[28px] text-balance">
                {guide.passExpired
                  ? isZh
                    ? `你的${getPassLabel(guide.expiredPassType || "7day", true)}已到期`
                    : `Your ${getPassLabel(guide.expiredPassType || "7day", false).toLowerCase()} access has ended`
                  : isZh
                  ? "兑换分享码后查看这条路线"
                  : "Redeem a code to open this route"}
              </h2>
            </div>
            {guide.description && <ClampedText text={guide.description} className="text-sm text-ink-soft leading-relaxed" />}
            <JournalButton variant={ownerPreview ? "paper" : "redeem"} onClick={onUnlock} className="w-full min-h-[52px] text-base">
              {ownerPreview ? (isZh ? "退出访客视角" : "Exit visitor preview") : isZh ? "输入分享码" : "Enter a code"}
            </JournalButton>
            {ownerPreview ? (
              <p className="text-xs text-ink-muted">
                {isZh ? "这是读者兑换前看到的样子：不显示地图和站点。" : "This is what readers see before redeeming: no map and no stops."}
              </p>
            ) : (
              <div className="pt-4 border-t-[1.5px] border-dashed border-ink/20 space-y-3">
                <h3 className="text-sm font-bold text-ink">{isZh ? "怎么拿到分享码" : "How to get a code"}</h3>
                <ol className="space-y-2.5">
                  {steps.map((step, i) => (
                    <li key={step} className="flex items-start gap-2.5 text-sm text-ink-soft">
                      <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-full border-[1.5px] border-ink bg-paper font-round text-xs font-semibold text-ink flex items-center justify-center flex-shrink-0"
                      >
                        {i + 1}
                      </span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
                <NoCodeHelp guide={guide} contact={contact} align="left" />
                {reviews.length > 0 && (
                  <a href="#route-reviews" className="inline-flex min-h-11 items-center text-sm font-semibold text-mint-deep hover:underline underline-offset-4">
                    {isZh ? `先看看评价（${reviews.length}）` : `Read reviews (${reviews.length})`}
                  </a>
                )}
              </div>
            )}
          </section>

          <div className="space-y-6 md:space-y-8">
            {/* The creator: who made it and where their free routes are */}
            {guide.creator?.id && (
              <section aria-label={isZh ? "创作者" : "Creator"} className="j-paper p-4 pt-6 sm:p-5 sm:pt-6 space-y-2 md:rotate-[0.4deg]">
                <Washi pattern="mint" className="-top-3 right-8 w-20 rotate-6" />
                <CreatorLink creator={guide.creator} className="text-sm" />
                {creatorBio && <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap break-words">{creatorBio}</p>}
                <Link href={getCreatorHref(guide.creator)} className="inline-flex min-h-11 items-center text-sm font-semibold text-mint-deep hover:underline underline-offset-4">
                  {isZh ? "看 TA 的全部路线，免费的排在前面" : "See all their routes, free ones first"}
                </Link>
              </section>
            )}

            <section id="route-reviews" className="j-paper scroll-mt-4 overflow-hidden">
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
