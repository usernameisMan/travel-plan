"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Heart, Lock, MapPin, MessageCircle, Star, Ticket } from "lucide-react";
import { CreatorLink } from "@/components/CreatorLink";
import { Card } from "@/components/ui/card";
import type { CreatorRef } from "@/lib/creators";
import { plural } from "@/lib/plural";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/store/languageStore";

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
}

/** Locked routes open a preview with the reviews instead of the route page */
export const isRouteLocked = (route: RouteCardData) => route.isCodeGated && !route.isPurchased && !route.isOwner;

function getStaticMapCoverUrl(
  coords?: Array<[number, number]>,
  isLocked = false,
  coarseCenter?: [number, number] | null
): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  // Locked routes: NEVER draw any pins — only show a coarse city backdrop (heavily blurred)
  if (isLocked) {
    if (!coarseCenter) return null;
    return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${coarseCenter[0].toFixed(1)},${coarseCenter[1].toFixed(1)},10,0/600x260@2x?access_token=${token}`;
  }
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const valid = coords.slice(0, 8);
  const pins = valid
    .map(([lng, lat], idx) => `pin-s-${idx + 1}+7C3AED(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  const viewport =
    valid.length === 1
      ? `${valid[0][0].toFixed(5)},${valid[0][1].toFixed(5)},12,0`
      : "auto";
  const padding = valid.length > 1 ? "&padding=44" : "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/${viewport}/600x260@2x?access_token=${token}${padding}`;
}

interface RouteCardProps {
  route: RouteCardData;
  onToggleFavorite: (route: RouteCardData) => void;
  onPreview: (route: RouteCardData) => void;
  /** Off on the creator's own page, where every route is theirs */
  showCreator?: boolean;
}

export function RouteCard({ route, onToggleFavorite, onPreview, showCreator = true }: RouteCardProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [coverFailed, setCoverFailed] = useState(false);
  const isLocked = isRouteLocked(route);
  const coverUrl =
    route.coverImgUrl?.trim() || getStaticMapCoverUrl(route.previewCoords, isLocked, route.coarseCenter);

  return (
    <Card
      className="group relative h-full overflow-hidden bg-white rounded-2xl border border-brand-100 shadow-none hover:border-brand-300 hover:shadow-lg transition-shadow duration-200 flex flex-col"
    >
      <div className="relative h-40 w-full overflow-hidden bg-brand-950">
        {coverUrl && !coverFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            className={cn(
              "w-full h-full object-cover transition-transform duration-300",
              isLocked ? "blur-md scale-110 brightness-50" : "group-hover:scale-[1.03]"
            )}
            loading="lazy"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <MapPin className="h-8 w-8 text-white/70" />
          </div>
        )}
        {isLocked && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Lock className="w-8 h-8 text-white/90" />
          </div>
        )}

        <span
          className={cn(
            "absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-white text-xs font-bold",
            route.isCodeGated ? "bg-brand-700" : "bg-emerald-700"
          )}
        >
          {route.isCodeGated ? (isZh ? "凭码解锁" : "Code-Gated") : isZh ? "免费" : "Free"}
        </span>

        <button
          type="button"
          onClick={() => onToggleFavorite(route)}
          className="absolute top-2 right-2 z-20 w-11 h-11 md:w-9 md:h-9 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center transition active:scale-90"
          aria-label={isZh ? "收藏" : "Favorite"}
          aria-pressed={route.isFavorited}
        >
          <Heart
            className={cn("w-4 h-4", route.isFavorited ? "fill-pink-500 text-pink-500" : "text-gray-500")}
          />
        </button>

        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-[11px] font-semibold">
          <span className="px-2 py-0.5 rounded-full bg-black/60">
            {isZh ? `${route.days} 天 · ${route.places} 站` : `${route.days}d · ${plural(route.places, "stop")}`}
          </span>
          {(route.isOwner || (route.isCodeGated && route.isPurchased)) && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700">
              <CheckCircle2 className="w-3 h-3" />
              {route.isOwner ? (isZh ? "我的" : "Mine") : isZh ? "已解锁" : "Unlocked"}
            </span>
          )}
        </div>
      </div>

      <div className="p-4 flex flex-col flex-1">
        <h2 className="text-base font-bold text-gray-900 line-clamp-1">
          {isLocked ? (
            // The ::after overlay makes the whole card clickable while inner buttons stay usable
            <button
              type="button"
              onClick={() => onPreview(route)}
              className="text-left group-hover:text-brand-600 after:absolute after:inset-0 after:z-10"
            >
              {route.name}
            </button>
          ) : (
            <Link
              href={`/travelPlans/${route.id}`}
              className="group-hover:text-brand-600 after:absolute after:inset-0 after:z-10"
            >
              {route.name}
            </Link>
          )}
        </h2>
        {route.description && (
          <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed">{route.description}</p>
        )}
        {showCreator && <CreatorLink creator={route.creator} className="relative z-20 text-xs mt-2 w-fit max-w-full" />}
        {route.creatorContact && (
          <p className="relative z-20 flex items-center gap-1.5 text-xs text-brand-800 mt-2.5 w-fit max-w-full">
            <MessageCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate select-all" title={route.creatorContact}>
              {route.creatorContact}
            </span>
          </p>
        )}

        <div className="mt-auto pt-3">
          <div className="flex items-center justify-between text-xs text-gray-500 pt-2.5 border-t border-gray-100">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1" title={isZh ? "浏览" : "Views"}>
                <Eye className="w-3.5 h-3.5" />
                {route.views}
              </span>
              {route.isCodeGated && (
                <span className="inline-flex items-center gap-1">
                  <Ticket className="w-3.5 h-3.5" />
                  {isZh ? `${route.redeemedCount} 人兑换` : `${route.redeemedCount} redeemed`}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onPreview(route)}
              className="tap-area relative z-20 inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
            >
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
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
    </Card>
  );
}
