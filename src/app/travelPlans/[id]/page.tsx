"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { BookmarkPlus, Eye, Heart, KeyRound, Lock, MessageSquare, MoreHorizontal, Pencil, Share2 } from "lucide-react";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { getPassLabel, isPassActive, type PassType } from "@/lib/access";
import type { CreatorRef } from "@/lib/creators";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarTrigger } from "@/components/ui/menubar";
import { CreatorLink } from "@/components/CreatorLink";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import { RedeemDialog, takePendingRedeem } from "@/components/RedeemDialog";
import { shareLink } from "@/lib/shareLink";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { guessTransportMode } from "@/lib/transportGuess";
import { cn } from "@/lib/utils";
import { RouteViewer } from "@/components/route-viewer/RouteViewer";
import { AccessBadge, ViewerHeader } from "@/components/route-viewer/ViewerHeader";
import { SaveCopyDialog } from "@/components/route-viewer/SaveCopyDialog";
import { normalizeDays, routeText } from "@/components/route-viewer/normalize";
import { dayCount, formatShortEnd, stopCount } from "@/components/route-viewer/format";
import type { TravelProfile } from "@/components/route-viewer/types";
import { ReviewsPanel, type GuideReview } from "./ReviewsPanel";
import { LockedRouteView } from "./LockedRouteView";

interface CreatorPublicProfile {
  bio?: string;
  contactInfo?: string;
}

interface MarketGuideDetail {
  id: number;
  name: string;
  description: string;
  coverImgUrl?: string | null;
  isCodeGated: boolean;
  views: number;
  favoritesCount: number;
  redeemedCount: number;
  creatorContact?: string;
  creator?: CreatorRef | null;
  isFavorited: boolean;
  isOwner: boolean;
  unlocked: boolean;
  canClone: boolean;
  passType?: PassType | null;
  passExpired: boolean;
  expiredPassType?: PassType | null;
  accessExpiresAt?: string | null;
  totalStops: number;
  lockedStops: number;
  createdAt: string;
  itineraryDays: unknown[];
}

export default function RouteDetailPage() {
  const params = useParams();
  const router = useRouter();
  const guideId = params?.id as string;

  const { isAuthenticated, isLoading: authLoading, user, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [guide, setGuide] = useState<MarketGuideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);

  const [reviews, setReviews] = useState<GuideReview[]>([]);
  const [avgRating, setAvgRating] = useState(0);
  const [creatorProfile, setCreatorProfile] = useState<CreatorPublicProfile | null>(null);

  const [redeemOpen, setRedeemOpen] = useState(false);
  const [pendingCode, setPendingCode] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);
  // Owner preview: lets the creator see what a visitor without a code sees
  const [previewAsVisitor, setPreviewAsVisitor] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const initialProfileRef = useRef<TravelProfile | null>(null);

  const ensureToken = useCallback(async () => {
    if (!isAuthenticated) return null;
    let token = useAuthStore.getState().token;
    if (!token) {
      try {
        token = await getAccessTokenSilently({ cacheMode: "on" });
        useAuthStore.getState().setToken(token);
      } catch {
        return null;
      }
    }
    return token;
  }, [isAuthenticated, getAccessTokenSilently]);

  const fetchGuide = useCallback(async () => {
    if (!guideId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await loadWithOfflineCopy(
        `route:${guideId}`,
        async () => {
          await ensureToken();
          return (await http.get(`/api/marketplace/${guideId}`, { requiresAuth: false, optionalAuth: true })) as any;
        },
        (data) => data?.data?.accessExpiresAt
      );
      if (res?.data) setGuide(res.data);
      else setError("notFound");
    } catch (err) {
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [guideId, ensureToken]);

  const fetchExtras = useCallback(async () => {
    if (!guideId) return;
    try {
      const res = (await http.get(`/api/marketplace/${guideId}/extras`, { requiresAuth: false, optionalAuth: true })) as any;
      if (res?.data) {
        setReviews(res.data.reviews || []);
        setAvgRating(res.data.avgRating || 0);
        setCreatorProfile(res.data.creatorProfile || null);
      }
    } catch {
      // non-fatal
    }
  }, [guideId]);

  useEffect(() => {
    // Wait for the session: fetching as a visitor first would load everything twice
    if (authLoading) return;
    fetchGuide();
  }, [authLoading, fetchGuide]);

  useEffect(() => {
    fetchExtras();
  }, [fetchExtras]);

  useDocumentTitle(guide?.name);

  // Lock an open page when the pass runs out. Navigation in progress is not cut off.
  const passEnd = guide?.unlocked ? guide.accessExpiresAt : null;
  useEffect(() => {
    if (!passEnd || isNavigating) return;
    let done = false;
    const check = () => {
      if (done || isPassActive(passEnd)) return;
      done = true;
      fetchGuide();
    };
    // A single long timer would stop while the device sleeps
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [passEnd, isNavigating, fetchGuide]);

  // Finish a redemption for this route that was started before signing in
  const gid = guide?.id;
  useEffect(() => {
    if (authLoading || !isAuthenticated || !gid) return;
    const pending = takePendingRedeem((p) => p.guideId === gid);
    if (!pending) return;
    setPendingCode(pending.code);
    setRedeemOpen(true);
  }, [authLoading, isAuthenticated, gid]);

  const days = useMemo(() => normalizeDays(guide?.itineraryDays), [guide?.itineraryDays]);

  const handleLogin = () =>
    loginWithRedirect({
      appState: { returnTo: `/travelPlans/${guideId}` },
      authorizationParams: { ui_locales: getAuth0UiLocale(language) },
    });

  const handleShare = async () => {
    const result = await shareLink({ title: guide?.name, url: window.location.href });
    if (result === "copied") toast.success(isZh ? "已复制路线链接" : "Route link copied");
    else if (result === "failed") toast.error(isZh ? "复制失败，请手动复制浏览器地址栏" : "Copy failed");
  };

  const handleToggleFavorite = async () => {
    if (!guide) return;
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    try {
      await ensureToken();
      const res = guide.isFavorited
        ? ((await http.delete(`/api/marketplace/${guide.id}/favorite`)) as any)
        : ((await http.post(`/api/marketplace/${guide.id}/favorite`)) as any);
      setGuide((prev) =>
        prev
          ? { ...prev, isFavorited: Boolean(res?.data?.isFavorited), favoritesCount: res?.data?.favoritesCount ?? prev.favoritesCount }
          : null
      );
    } catch {
      toast.error(isZh ? "收藏操作失败" : "Failed to update favorite");
    }
  };

  const handleUnlock = () => {
    if (guide?.isOwner && previewAsVisitor) {
      setPreviewAsVisitor(false);
      return;
    }
    setPendingCode("");
    setRedeemOpen(true);
  };

  const handleSubmitReview = async (rating: number, comment: string) => {
    if (!guide) return false;
    if (!isAuthenticated) {
      handleLogin();
      return false;
    }
    try {
      await ensureToken();
      await http.post(`/api/marketplace/${guide.id}/reviews`, {
        rating,
        comment,
        userName: user?.name || user?.nickname || (isZh ? "旅行者" : "Traveler"),
      });
      toast.success(isZh ? "评价已发布" : "Review posted");
      await fetchExtras();
      return true;
    } catch {
      toast.error(isZh ? "发布评价失败" : "Failed to post review");
      return false;
    }
  };

  const handleSaveCopy = async () => {
    if (!guide || !isAuthenticated) return;
    setSaving(true);
    try {
      await ensureToken();
      const res = (await http.post(`/api/marketplace/${guide.id}/clone`, {})) as any;
      if (res?.data?.id) setSavedId(res.data.id);
    } catch {
      toast.error(isZh ? "保存副本失败，请确认已永久解锁这条路线" : "Could not save a copy");
    } finally {
      setSaving(false);
    }
  };

  // A refetch (after redeeming a code) keeps the page, so the map is not torn down and rebuilt
  if (loading && !guide) {
    return <TripDetailSkeleton label={isZh ? "正在加载路线" : "Loading route"} className="h-full" />;
  }

  if (error || !guide) {
    return (
      <LoadError
        kind={error || "notFound"}
        notFoundTitle={isZh ? "找不到这条路线" : "Route not found"}
        notFoundText={isZh ? "它可能已被作者删除，或改为私密。" : "The author may have deleted it or made it private."}
        onRetry={fetchGuide}
      >
        <Button asChild className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
          <Link href="/travelPlans">{isZh ? "返回精选路线" : "Back to routes"}</Link>
        </Button>
      </LoadError>
    );
  }

  const ownerPreview = guide.isOwner && guide.isCodeGated && previewAsVisitor;
  const unlocked = guide.unlocked && !ownerPreview;
  const contact = guide.creatorContact || creatorProfile?.contactInfo;
  // The server only accepts reviews of code-gated routes from people who redeemed a code
  const canReview = !guide.isCodeGated || (!guide.isOwner && (guide.unlocked || guide.passExpired));
  const hasPass = unlocked && !guide.isOwner && guide.isCodeGated && Boolean(guide.passType);

  if (initialProfileRef.current === null && unlocked && days.length > 0) {
    // The route's own words pick the starting mode ("地铁" routes open on transit); the reader can still switch
    initialProfileRef.current = guessTransportMode(routeText(guide.name, guide.description, days)) as TravelProfile;
  }

  const badge = hasPass ? (
    <AccessBadge tone="unlocked">
      {getPassLabel(guide.passType!, isZh)}
      {guide.accessExpiresAt && ` · ${isZh ? "至" : "until"} ${formatShortEnd(guide.accessExpiresAt, isZh)}`}
    </AccessBadge>
  ) : guide.isCodeGated ? (
    <AccessBadge tone="gated">{isZh ? "凭码解锁" : "Code-gated"}</AccessBadge>
  ) : (
    <AccessBadge tone="free">{isZh ? "免费" : "Free"}</AccessBadge>
  );

  const meta = (
    <>
      <CreatorLink creator={guide.creator} className="min-w-[4.5rem] max-w-[11rem] flex-shrink" />
      <span className="min-w-0 truncate">
        {dayCount(days.length || guide.itineraryDays.length, isZh)} · {stopCount(guide.totalStops, isZh)}
      </span>
      <span className="hidden sm:inline-flex items-center gap-1 flex-shrink-0" title={isZh ? "浏览" : "Views"}>
        <Eye className="w-3 h-3" aria-hidden="true" />
        <span className="sr-only">{isZh ? "浏览" : "Views"}</span>
        {guide.views}
      </span>
      {guide.isCodeGated && guide.redeemedCount > 0 && (
        <span className="hidden sm:inline-flex items-center gap-1 flex-shrink-0">
          <KeyRound className="w-3 h-3" aria-hidden="true" />
          {isZh ? `${guide.redeemedCount} 人兑换` : `${guide.redeemedCount} redeemed`}
        </span>
      )}
    </>
  );

  const actions = (
    <>
      {guide.isOwner && guide.isCodeGated && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPreviewAsVisitor((v) => !v)}
          className={cn(
            "h-9 px-2.5 rounded-xl text-xs items-center gap-1.5",
            // Phones get the toggle in the menu while unlocked, and as the header button while previewing
            previewAsVisitor ? "flex border-brand-300 bg-brand-50 text-brand-800" : "hidden sm:flex text-gray-700"
          )}
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          {previewAsVisitor ? (isZh ? "退出访客视角" : "Exit preview") : isZh ? "预览访客视角" : "Visitor preview"}
        </Button>
      )}
      {guide.isOwner && (
        <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex h-9 px-2.5 rounded-xl text-xs items-center gap-1">
          <Link href={`/createTravelPlan?packetId=${guide.id}`}>
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            {isZh ? "编辑" : "Edit"}
          </Link>
        </Button>
      )}
      <Button
        variant="outline"
        size="icon"
        onClick={handleShare}
        className="tap-area w-9 h-9 rounded-xl text-gray-700"
        title={isZh ? "分享路线" : "Share route"}
        aria-label={isZh ? "分享路线" : "Share route"}
      >
        <Share2 className="w-4 h-4" aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={handleToggleFavorite}
        aria-label={isZh ? "收藏" : "Save to favorites"}
        aria-pressed={guide.isFavorited}
        className="tap-area h-9 px-2.5 rounded-xl"
      >
        <Heart className={cn("w-4 h-4 sm:mr-1", guide.isFavorited ? "fill-brand-600 text-brand-600" : "text-gray-500")} aria-hidden="true" />
        <span className="hidden sm:inline text-xs">{guide.isFavorited ? (isZh ? "已收藏" : "Saved") : isZh ? "收藏" : "Favorite"}</span>
      </Button>
      {unlocked && guide.canClone && (
        <Button
          size="sm"
          onClick={() => setSaveOpen(true)}
          className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 text-xs font-semibold"
        >
          <BookmarkPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
          {isZh ? "保存副本" : "Save a copy"}
        </Button>
      )}
      {/* Phones: one menu keeps the title readable */}
      {unlocked && (guide.canClone || guide.isOwner) && (
        <Menubar className="sm:hidden h-9 p-0 border-0 bg-transparent">
          <MenubarMenu>
            <MenubarTrigger
              aria-label={isZh ? "更多操作" : "More actions"}
              className="tap-area w-9 h-9 p-0 justify-center rounded-xl border border-input bg-background text-gray-700"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </MenubarTrigger>
            <MenubarContent align="end" className="rounded-xl">
              {guide.canClone && (
                <MenubarItem onSelect={() => setSaveOpen(true)} className="h-11 gap-2.5">
                  <BookmarkPlus className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  {isZh ? "保存副本" : "Save a copy"}
                </MenubarItem>
              )}
              {guide.isOwner && (
                <MenubarItem onSelect={() => router.push(`/createTravelPlan?packetId=${guide.id}`)} className="h-11 gap-2.5">
                  <Pencil className="w-4 h-4 text-gray-500" aria-hidden="true" />
                  {isZh ? "编辑" : "Edit"}
                </MenubarItem>
              )}
              {guide.isOwner && guide.isCodeGated && (
                <MenubarItem onSelect={() => setPreviewAsVisitor(true)} className="h-11 gap-2.5">
                  <Lock className="w-4 h-4 text-gray-500" aria-hidden="true" />
                  {isZh ? "预览访客视角" : "Visitor preview"}
                </MenubarItem>
              )}
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
      )}
    </>
  );

  const header = (
    <ViewerHeader title={guide.name} backLabel={isZh ? "返回精选路线" : "Back to routes"} backHref="/travelPlans" badge={badge} meta={meta} actions={actions} />
  );

  const redeemDialog = (
    <RedeemDialog
      open={redeemOpen}
      onOpenChange={setRedeemOpen}
      guide={{ id: guide.id, name: guide.name, creator: guide.creator, contact }}
      initialCode={pendingCode}
      autoSubmit={Boolean(pendingCode)}
      onRedeemed={() => fetchGuide()}
      closeOnDone
    />
  );

  if (!unlocked) {
    return (
      <>
        <LockedRouteView
          header={header}
          guide={{
            name: guide.name,
            description: guide.description,
            days: guide.itineraryDays.length,
            totalStops: guide.totalStops,
            creator: guide.creator,
            passExpired: guide.passExpired,
            expiredPassType: guide.expiredPassType,
          }}
          ownerPreview={ownerPreview}
          contact={contact}
          creatorBio={creatorProfile?.bio}
          reviews={reviews}
          avgRating={avgRating}
          canReview={canReview}
          onSubmitReview={handleSubmitReview}
          onUnlock={handleUnlock}
          isZh={isZh}
        />
        {redeemDialog}
      </>
    );
  }

  const reviewsTab = {
    id: "reviews",
    label: (
      <>
        <MessageSquare className="hidden min-[360px]:block w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">
          {isZh ? "评价与作者" : "Reviews"} ({reviews.length})
        </span>
      </>
    ),
    content: (
      <ReviewsPanel reviews={reviews} avgRating={avgRating} isZh={isZh} canReview={guide.isOwner ? null : canReview} onSubmit={handleSubmitReview}>
        <div className="rounded-2xl bg-brand-50 border border-brand-100 p-3.5 space-y-1.5">
          <CreatorLink creator={guide.creator} className="text-sm" />
          {creatorProfile?.bio && <p className="text-xs text-gray-700 leading-relaxed">{creatorProfile.bio}</p>}
          {contact && (
            <p className="text-xs text-gray-700">
              {isZh ? "联系方式：" : "Contact: "}
              <span className="font-semibold text-gray-900 select-all break-all">{contact}</span>
            </p>
          )}
          {!contact && !guide.isOwner && <ContactLoginPrompt className="text-xs" />}
        </div>
      </ReviewsPanel>
    ),
  };

  const footer =
    guide.canClone ? (
      <Button onClick={() => setSaveOpen(true)} className="sm:hidden w-full h-11 mt-1 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
        <BookmarkPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
        {isZh ? "保存副本" : "Save a copy"}
      </Button>
    ) : undefined;

  return (
    <>
      <RouteViewer
        days={days}
        description={guide.description}
        initialProfile={initialProfileRef.current || "driving"}
        header={header}
        footer={footer}
        extraTab={reviewsTab}
        layerPrefix="mp-route"
        onNavigatingChange={setIsNavigating}
      />
      {redeemDialog}
      <SaveCopyDialog
        open={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open);
          if (!open) setSavedId(null);
        }}
        routeName={guide.name}
        days={days.length}
        stops={days.reduce((sum, d) => sum + d.stops.length, 0)}
        signedIn={isAuthenticated}
        saving={saving}
        savedId={savedId}
        onConfirm={handleSaveCopy}
        isZh={isZh}
      />
    </>
  );
}
