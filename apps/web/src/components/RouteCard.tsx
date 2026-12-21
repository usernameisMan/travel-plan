"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Lock, MessageCircle, Star, Ticket } from "lucide-react";
import { CreatorLink } from "@/components/CreatorLink";
import { FavoriteHeart } from "@/components/FavoriteHeart";
import { Washi } from "@/components/journal";
import type { CreatorRef } from "@/lib/creators";
import { isPassActive } from "@/lib/access";
import { dayCount, formatShortEnd, stopCount } from "@/components/route-viewer/format";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/store/languageStore";
import s from "./RouteCard.module.css";

export interface RouteCardData {
  id: number;
  name: string;
  description: string;
  coverImgUrl?: string | null;
  isCodeGated: boolean;
  days: number;
  places: number;
  previewCoords?: Array<[number, number]>;
  coarseCenter?: [number, number] | null;
  views: number;
  favoritesCount: number;
  redeemedCount: number;
  reviewCount: number;
  avgRating: number;
  creatorContact?: string;
  creator?: CreatorRef | null;
  isFavorited: boolean;
  isPurchased: boolean;
  isOwner: boolean;
  /** End of the reader's 1-day code or subscription; null for permanent access */
  accessExpiresAt?: string | null;
}

/** Locked routes open a preview with the reviews instead of the route page */
export const isRouteLocked = (route: RouteCardData) => route.isCodeGated && !route.isPurchased && !route.isOwner;

interface RouteCardProps {
  route: RouteCardData;
  onToggleFavorite: (route: RouteCardData) => void;
  onPreview: (route: RouteCardData) => void;
  /** Off on the creator's own page, where every route is theirs and the contact is in the page header */
  showCreator?: boolean;
}

const TAPES = ["stripe", "dots", "mint"] as const;

/** A route as a postcard taped to the mat, the same card the homepage shows in "Real routes" */
export function RouteCard({ route, onToggleFavorite, onPreview, showCreator = true }: RouteCardProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [coverFailed, setCoverFailed] = useState(false);
  const isLocked = isRouteLocked(route);
  const coverUrl =
    route.coverImgUrl?.trim() || getStaticMapCoverUrl(route.previewCoords, { locked: isLocked, coarseCenter: route.coarseCenter });
  const unlockedBadge = route.isOwner || (route.isCodeGated && route.isPurchased);

  return (
    <article className={cn("j-paper flex h-full flex-col", s.card)}>
      <Washi pattern={TAPES[route.id % TAPES.length]} className={s.tape} />
      <div className={s.cover}>
        {coverUrl && !coverFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            className={cn("h-full w-full object-cover", isLocked && "blur-[3px] scale-105 saturate-50")}
            loading="lazy"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-mint" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="h-16 w-16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="32" cy="32" r="27" />
              <path d="M32 16c-6.6 0-11 4.6-11 10.4 0 7.8 11 17.6 11 17.6s11-9.8 11-17.6C43 20.6 38.6 16 32 16z" />
              <circle cx="32" cy="26.5" r="3.4" fill="currentColor" stroke="none" />
            </svg>
          </div>
        )}
        {isLocked && (
          <div className="absolute inset-0 flex items-center justify-center px-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-paper px-3 py-1.5 text-xs font-semibold text-ink">
              <Lock className="h-3.5 w-3.5 text-peach-deep" aria-hidden="true" />
              {isZh ? "兑换分享码后显示站点" : "Stops show after redeeming"}
            </span>
          </div>
        )}

        <span
          className={cn(
            "absolute left-2 top-2 rounded-full border-[1.5px] bg-paper px-2.5 py-0.5 text-xs font-bold",
            route.isCodeGated ? "border-peach-deep text-peach-deep" : "border-mint-deep text-mint-deep"
          )}
        >
          {route.isCodeGated ? (isZh ? "凭码解锁" : "Code-gated") : isZh ? "免费" : "Free"}
        </span>

        <button
          type="button"
          onClick={() => onToggleFavorite(route)}
          className="absolute right-1.5 top-1.5 z-20 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-paper transition-transform hover:-translate-y-px focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep motion-reduce:transition-none"
          aria-label={isZh ? "收藏" : "Favorite"}
          aria-pressed={route.isFavorited}
        >
          <FavoriteHeart on={route.isFavorited} className="h-[18px] w-[18px]" />
        </button>

        {unlockedBadge && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border-[1.5px] border-mint-deep bg-paper px-2 py-0.5 text-xs font-semibold text-mint-deep">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {route.isOwner
              ? isZh
                ? "我的"
                : "Mine"
              : isPassActive(route.accessExpiresAt)
              ? isZh
                ? `已解锁 · 至 ${formatShortEnd(route.accessExpiresAt!, true)}`
                : `Unlocked · until ${formatShortEnd(route.accessExpiresAt!, false)}`
              : isZh
              ? "已解锁"
              : "Unlocked"}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1 pt-3.5">
        <h2 className="text-[17px] font-bold leading-snug text-ink line-clamp-2">
          {isLocked ? (
            // The ::after overlay makes the whole card clickable while inner buttons stay usable
            <button
              type="button"
              onClick={() => onPreview(route)}
              className="rounded-sm text-left after:absolute after:inset-0 after:z-10 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-sky-deep"
            >
              {route.name}
            </button>
          ) : (
            <Link
              href={`/travelPlans/${route.id}`}
              className="rounded-sm after:absolute after:inset-0 after:z-10 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-sky-deep"
            >
              {route.name}
            </Link>
          )}
        </h2>
        <p className="mt-1 text-[13.5px] text-ink-muted tabular-nums">
          {dayCount(route.days, isZh)} · {stopCount(route.places, isZh)}
        </p>
        {route.description && (
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft line-clamp-2">{route.description}</p>
        )}
        {showCreator && <CreatorLink creator={route.creator} className="relative z-20 mt-2 w-fit max-w-full text-[13px]" />}
        {/* Labelled, and only where the creator differs per card: their own page shows it once in the header */}
        {showCreator && route.creatorContact && (
          <p className="relative z-20 mt-2 flex w-fit max-w-full items-center gap-1.5 text-[13px] text-ink-soft">
            <MessageCircle className="h-3.5 w-3.5 flex-shrink-0 text-ink-muted" aria-hidden="true" />
            <span className="flex-shrink-0">{isZh ? "联系方式：" : "Contact:"}</span>
            <span className={cn("truncate select-all font-medium text-ink", isZh && "-ml-1.5")} title={route.creatorContact}>
              {route.creatorContact}
            </span>
          </p>
        )}

        <div className="mt-auto pt-3">
          <div className="flex items-center justify-between border-t-[1.5px] border-dashed border-ink/20 pt-2.5 text-xs text-ink-muted">
            <div className="flex items-center gap-3 tabular-nums">
              <span className="inline-flex items-center gap-1" title={isZh ? "浏览" : "Views"}>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {route.views}
              </span>
              {/* Always shown on code-gated routes, zero included, so readers can see how many have redeemed */}
              {route.isCodeGated && (
                <span className="inline-flex items-center gap-1" title={isZh ? "兑换人数" : "Redeemed by"}>
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  {isZh ? `${route.redeemedCount} 人兑换` : `${route.redeemedCount} redeemed`}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onPreview(route)}
              className="tap-area relative z-20 inline-flex items-center gap-1 rounded-sm font-semibold text-mint-deep underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
            >
              <Star className="h-3.5 w-3.5 fill-butter text-butter-deep" aria-hidden="true" />
              {route.reviewCount > 0
                ? isZh
                  ? `${route.avgRating.toFixed(1)} · ${route.reviewCount} 条评价`
                  : `${route.avgRating.toFixed(1)} (${route.reviewCount})`
                : isZh
                ? "查看评价"
                : "Reviews"}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
