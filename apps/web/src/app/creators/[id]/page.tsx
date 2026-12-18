"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { BookOpen, KeyRound, Loader2, MapPin, MessageCircle, Pencil, UserRound } from "lucide-react";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { RedeemCodeButton } from "@/components/RedeemCodeButton";
import { RouteCard, isRouteLocked, type RouteCardData } from "@/components/RouteCard";
import { RoutePreviewDialog } from "@/components/RoutePreviewDialog";
import { Button } from "@/components/ui/button";
import { formatPassEnd, getCodeTypeName, isPassActive } from "@/lib/access";
import { BRAND_HEX } from "@/lib/dayColors";
import { getCreatorName } from "@/lib/creators";
import { http } from "@/lib/http";
import { plural } from "@/lib/plural";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useToggleFavorite } from "@/lib/useToggleFavorite";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";

interface CreatorPageData {
  id: string;
  name: string;
  bio: string;
  /** Empty for visitors who are not signed in */
  contactInfo: string;
  isOwner: boolean;
  /** End of the reader's own subscription, also when it has passed */
  subscriptionExpiresAt: string | null;
  routes: RouteCardData[];
}

const PIN_HEX = BRAND_HEX.replace("#", "").toLowerCase();

/**
 * A wide map of where this creator's free routes start. Only free routes are drawn: code-gated
 * routes stay zero-preview, so none of their places or cities may show here.
 */
function getFreeRoutesMapUrl(routes: RouteCardData[]): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  const starts = routes
    .filter((route) => !route.isCodeGated)
    .map((route) => route.previewCoords?.[0])
    .filter((c): c is [number, number] => Array.isArray(c) && c.length === 2)
    .slice(0, 20);
  if (starts.length === 0) return null;
  // Unnumbered pins: the routes have no order, so numbers would suggest one
  const pins = starts.map(([lng, lat]) => `pin-s+${PIN_HEX}(${lng.toFixed(4)},${lat.toFixed(4)})`).join(",");
  const viewport = starts.length === 1 ? `${starts[0][0].toFixed(4)},${starts[0][1].toFixed(4)},9,0` : "auto";
  const padding = starts.length > 1 ? "&padding=40" : "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/${viewport}/1200x220@2x?access_token=${token}${padding}`;
}

export default function CreatorPage() {
  const creatorId = useParams()?.id as string;
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [creator, setCreator] = useState<CreatorPageData | null>(null);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [previewRoute, setPreviewRoute] = useState<RouteCardData | null>(null);
  /** Set when the page is the signed-in user's own and it is not public yet */
  const [ownUnpublished, setOwnUnpublished] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  const fetchCreator = useCallback(async () => {
    try {
      if (isAuthenticated && !useAuthStore.getState().token) {
        // Without a token the page still loads, as a visitor sees it
        await getAccessTokenSilently({ cacheMode: "on" })
          .then((token) => useAuthStore.getState().setToken(token))
          .catch(() => undefined);
      }
      const res = await http.get<{ data: CreatorPageData }>(
        `/api/marketplace/creators/${encodeURIComponent(creatorId)}`,
        { requiresAuth: false, optionalAuth: true }
      );
      setCreator(res.data);
      setOwnUnpublished(res.data.isOwner && res.data.routes.length === 0);
      setError(null);
    } catch (err) {
      console.error("Failed to load creator:", err);
      const kind = getLoadErrorKind(err);
      // A brand-new account has no page yet: tell its owner how to start one, not that it is missing
      if (kind === "notFound" && isAuthenticated && useAuthStore.getState().token) {
        try {
          const own = await http.get<{ data: { creatorId: string } }>("/api/creator/dashboard");
          if (own.data.creatorId === creatorId) {
            setOwnUnpublished(true);
            setError(null);
            return;
          }
        } catch {
          // Fall through to the plain not-found card
        }
      }
      setError(kind);
    }
  }, [creatorId, isAuthenticated, getAccessTokenSilently]);

  useEffect(() => {
    if (!authLoading) fetchCreator();
  }, [authLoading, fetchCreator]);

  const name = getCreatorName(creator, isZh);
  useDocumentTitle(creator && name);

  const handleFavoriteChange = useCallback(
    (routeId: number, next: { isFavorited: boolean; favoritesCount: number }) =>
      setCreator(
        (prev) => prev && { ...prev, routes: prev.routes.map((r) => (r.id === routeId ? { ...r, ...next } : r)) }
      ),
    []
  );
  const toggleFavorite = useToggleFavorite(handleFavoriteChange);

  if (ownUnpublished) {
    return (
      <div className="w-full min-h-screen pb-16">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
          <div className="rounded-3xl bg-white border border-brand-100 shadow-sm p-6 sm:p-8">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center" aria-hidden="true">
              <UserRound className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-extrabold text-gray-900 mt-4">{isZh ? "你的主页还没上线" : "Your page is not live yet"}</h1>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">
              {isZh
                ? "把一条路线设成「免费公开」或「凭码解锁」，读者就能在这里看到你的名片和全部公开路线。现在只有你能打开这个地址。"
                : "Make a route public or code-gated and readers will find your profile and all your public routes here. Right now only you can open this address."}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-2">
              <Button asChild className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold">
                <Link href="/packets">{isZh ? "去公开一条路线" : "Make a route public"}</Link>
              </Button>
              <Button asChild variant="outline" className="h-11 rounded-xl">
                <Link href="/creator#profile-heading">
                  <Pencil className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isZh ? "编辑名片" : "Edit profile"}
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !creator) {
    return (
      <LoadError
        kind={error}
        onRetry={fetchCreator}
        notFoundTitle={isZh ? "这个创作者主页还没有对外显示" : "This creator page is not public yet"}
        notFoundText={
          isZh
            ? "创作者至少公开一条路线后，主页才会对外显示；也可能是地址有误。如果这是你自己的主页，去「我的路线」公开一条路线就行。"
            : "A creator page shows once they make at least one route public, or the address may be wrong. If this is your page, make a route public in My routes."
        }
      >
        <Link href="/travelPlans" className="text-sm font-semibold text-brand-700 hover:underline">
          {isZh ? "去看精选路线" : "Browse routes"}
        </Link>
      </LoadError>
    );
  }
  if (!creator) {
    return (
      <div role="status" aria-label={isZh ? "加载中" : "Loading"} className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="w-9 h-9 text-brand-600 animate-spin" />
      </div>
    );
  }

  // Free routes first: they show what this creator's locked routes are like
  const routes = [...creator.routes].sort((a, b) => Number(a.isCodeGated) - Number(b.isCodeGated));
  const gatedCount = routes.filter((route) => route.isCodeGated).length;
  const freeCount = routes.length - gatedCount;
  const isSubscribed = isPassActive(creator.subscriptionExpiresAt);
  const unlockedGatedCount = routes.filter((route) => route.isCodeGated && route.isPurchased).length;
  const allGatedUnlocked = gatedCount > 0 && unlockedGatedCount === gatedCount;
  const mapUrl = mapFailed ? null : getFreeRoutesMapUrl(routes);
  // The page already shows this contact once; a card repeats it only when the route has its own
  const pageContact = creator.contactInfo.trim();
  const withoutPageContact = (route: RouteCardData): RouteCardData =>
    pageContact && route.creatorContact?.trim() === pageContact ? { ...route, creatorContact: undefined } : route;

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="bg-white border-b border-brand-100">
        {mapUrl && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mapUrl}
              alt={isZh ? `${name}的免费路线起点分布` : `Where ${name}'s free routes start`}
              className="w-full h-24 sm:h-36 rounded-2xl object-cover bg-brand-50 border border-brand-100"
              onError={() => setMapFailed(true)}
            />
          </div>
        )}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row md:items-start justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <div
              aria-hidden="true"
              className="w-16 h-16 rounded-2xl bg-brand-600 text-white text-2xl font-extrabold flex items-center justify-center flex-shrink-0"
            >
              {Array.from(name)[0]?.toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 break-words">{name}</h1>
              <p className="text-sm text-gray-600 mt-1">
                {isZh
                  ? `${freeCount} 条免费路线 · ${gatedCount} 条凭码解锁`
                  : `${plural(freeCount, "free route")} · ${gatedCount} code-gated`}
              </p>
              {creator.bio && (
                <p className="text-sm text-gray-700 mt-3 max-w-2xl leading-relaxed whitespace-pre-wrap break-words">
                  {creator.bio}
                </p>
              )}
              {creator.contactInfo && (
                <p className="flex items-start gap-1.5 text-sm text-brand-800 mt-3">
                  <MessageCircle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
                  <span className="sr-only">{isZh ? "联系方式：" : "Contact: "}</span>
                  <span className="select-all break-all">{creator.contactInfo}</span>
                </p>
              )}
              {!creator.contactInfo && !creator.isOwner && <ContactLoginPrompt className="text-sm mt-3" />}
            </div>
          </div>
          {creator.isOwner ? (
            <Button asChild variant="outline" className="flex-shrink-0 h-11 rounded-xl">
              <Link href="/creator">
                <Pencil className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {isZh ? "编辑名片与分享码" : "Edit profile and codes"}
              </Link>
            </Button>
          ) : (
            gatedCount > 0 && <RedeemCodeButton onRedeemed={fetchCreator} />
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {!creator.isOwner && gatedCount > 0 && (isSubscribed || !allGatedUnlocked) && (
          <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 flex items-start gap-3 text-sm text-brand-900">
            {isSubscribed ? (
              <BookOpen className="w-5 h-5 mt-0.5 flex-shrink-0" aria-hidden="true" />
            ) : (
              <KeyRound className="w-5 h-5 mt-0.5 flex-shrink-0" aria-hidden="true" />
            )}
            <div className="leading-relaxed space-y-1">
              {isSubscribed ? (
                <p>
                  {isZh ? "你已订阅，可查看下面全部路线，有效期至 " : "You are subscribed and can open every route below until "}
                  <strong>{formatPassEnd(creator.subscriptionExpiresAt!, isZh)}</strong>
                </p>
              ) : (
                <>
                  {creator.subscriptionExpiresAt && (
                    <p className="font-semibold">{isZh ? "你的阅读订阅已到期。" : "Your subscription has ended."}</p>
                  )}
                  <p>
                    {isZh
                      ? `只想看一条：向创作者买那条路线的 ${getCodeTypeName("1day", true)}（24 小时内可看）或${getCodeTypeName("permanent", true)}（保存一份副本）。`
                      : `For one route: get its ${getCodeTypeName("1day", false).toLowerCase()} (24 hours) or ${getCodeTypeName("permanent", false).toLowerCase()} (keeps a copy).`}
                  </p>
                  <p>
                    {isZh
                      ? `想看全部：${getCodeTypeName("creator_month", true)}在 30 天内解锁这位创作者的全部公开路线，包括期间新发布的，只能查看。`
                      : `For all of them: a ${getCodeTypeName("creator_month", false).toLowerCase()} opens every public route of this creator for 30 days, including new ones, view only.`}
                  </p>
                  <p className="text-brand-800">
                    {unlockedGatedCount > 0 &&
                      (isZh
                        ? `你已解锁其中 ${unlockedGatedCount} 条。`
                        : `You have unlocked ${unlockedGatedCount} of them. `)}
                    {creator.contactInfo
                      ? isZh
                        ? "分享码请通过上方的联系方式向创作者购买。"
                        : "Use the contact above to get a code from the creator."
                      : isZh
                      ? "分享码请向创作者获取。"
                      : "Ask the creator for a code."}
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {routes.length === 0 ? (
          <div className="text-center px-4 py-16 bg-white rounded-3xl border border-brand-100">
            <MapPin className="w-10 h-10 text-brand-600 mx-auto" aria-hidden="true" />
            <h2 className="text-xl font-bold text-gray-800 mt-4">{isZh ? "还没有公开的路线" : "No public routes yet"}</h2>
          </div>
        ) : (
          <div className="space-y-8">
            {[
              { key: "free", list: routes.filter((r) => !r.isCodeGated), title: isZh ? "免费路线" : "Free routes" },
              { key: "gated", list: routes.filter((r) => r.isCodeGated), title: isZh ? "凭码解锁" : "Code-gated" },
            ]
              .filter((group) => group.list.length > 0)
              .map((group) => (
                <section key={group.key} aria-labelledby={`routes-${group.key}`}>
                  <h2 id={`routes-${group.key}`} className="text-lg font-bold text-gray-900 mb-3">
                    {group.title}
                    <span className="ml-2 text-sm font-medium text-gray-500 tabular-nums">{group.list.length}</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 stagger-in">
                    {group.list.map((route) => (
                      <RouteCard
                        key={route.id}
                        route={withoutPageContact(route)}
                        onToggleFavorite={toggleFavorite}
                        // The preview gets the full route, contact included: it is where a reader decides to buy
                        onPreview={(shown) => setPreviewRoute(routes.find((r) => r.id === shown.id) ?? shown)}
                        showCreator={false}
                      />
                    ))}
                  </div>
                </section>
              ))}
          </div>
        )}
      </div>

      <RoutePreviewDialog
        route={previewRoute && { ...previewRoute, isLocked: isRouteLocked(previewRoute) }}
        onClose={() => setPreviewRoute(null)}
      />
    </div>
  );
}
