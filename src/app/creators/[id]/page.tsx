"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { BookOpen, KeyRound, Loader2, MapPin, MessageCircle, Pencil } from "lucide-react";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { RedeemCodeButton } from "@/components/RedeemCodeButton";
import { RouteCard, isRouteLocked, type RouteCardData } from "@/components/RouteCard";
import { RoutePreviewDialog } from "@/components/RoutePreviewDialog";
import { Button } from "@/components/ui/button";
import { formatPassEnd, isPassActive } from "@/lib/access";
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

export default function CreatorPage() {
  const creatorId = useParams()?.id as string;
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [creator, setCreator] = useState<CreatorPageData | null>(null);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [previewRoute, setPreviewRoute] = useState<RouteCardData | null>(null);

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
      setError(null);
    } catch (err) {
      console.error("Failed to load creator:", err);
      setError(getLoadErrorKind(err));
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

  if (error && !creator) {
    return (
      <LoadError
        kind={error}
        onRetry={fetchCreator}
        notFoundTitle={isZh ? "这个创作者主页还没有对外显示" : "This creator page is not public yet"}
        notFoundText={
          isZh
            ? "创作者至少公开一条路线后，主页才会对外显示；也可能是地址有误。如果这是你自己的主页，去「我的旅行计划」公开一条路线就行。"
            : "A creator page shows once they make at least one route public, or the address may be wrong. If this is your page, make a route public in My plans."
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

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="bg-white border-b border-brand-100">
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
        {!creator.isOwner && gatedCount > 0 && (
          <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 flex items-start gap-3 text-sm text-brand-900">
            {isSubscribed ? (
              <BookOpen className="w-5 h-5 mt-0.5 flex-shrink-0" aria-hidden="true" />
            ) : (
              <KeyRound className="w-5 h-5 mt-0.5 flex-shrink-0" aria-hidden="true" />
            )}
            <p className="leading-relaxed">
              {isSubscribed ? (
                <>
                  {isZh ? "你已订阅，可查看下面全部路线，有效期至 " : "You are subscribed and can open every route below until "}
                  <strong>{formatPassEnd(creator.subscriptionExpiresAt!, isZh)}</strong>
                </>
              ) : (
                <>
                  {creator.subscriptionExpiresAt && (
                    <strong>{isZh ? "你的阅读订阅已到期。" : "Your subscription has ended. "}</strong>
                  )}
                  {isZh
                    ? "兑换阅读订阅码后，30 天内可查看这位创作者的全部公开路线，包括期间新发布的。"
                    : "A subscription code opens all of this creator's public routes for 30 days, including new ones. "}
                  {creator.contactInfo
                    ? isZh
                      ? "阅读订阅码请通过上方的联系方式向创作者购买。"
                      : "Use the contact above to get a code from the creator."
                    : isZh
                    ? "阅读订阅码请向创作者获取。"
                    : "Ask the creator for a code."}
                </>
              )}
            </p>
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {group.list.map((route) => (
                      <RouteCard
                        key={route.id}
                        route={route}
                        onToggleFavorite={toggleFavorite}
                        onPreview={setPreviewRoute}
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
