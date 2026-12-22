"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { BookmarkPlus, Eye, KeyRound, Lock, MessageSquare, MoreHorizontal, Pencil, Share2 } from "lucide-react";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { getPassLabel, isPassActive, type PassType } from "@/lib/access";
import type { CreatorRef } from "@/lib/creators";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { JournalButton, journalButtonClass } from "@/components/journal";
import { Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarTrigger } from "@/components/ui/menubar";
import { CreatorLink } from "@/components/CreatorLink";
import { ContactLoginPrompt } from "@/components/ContactLoginPrompt";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import { RedeemDialog, takePendingRedeem } from "@/components/RedeemDialog";
import { shareLink } from "@/lib/shareLink";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useToggleFavorite } from "@/lib/useToggleFavorite";
import { guessTransportMode } from "@/lib/transportGuess";
import { cn } from "@/lib/utils";
import { RouteViewer } from "@/components/route-viewer/RouteViewer";
import { AccessBadge, ViewerHeader, headerButton, headerIconButton } from "@/components/route-viewer/ViewerHeader";
import { SaveCopyDialog } from "@/components/route-viewer/SaveCopyDialog";
import { normalizeDays, routeText } from "@/components/route-viewer/normalize";
import { dayCount, formatShortEnd, stopCount } from "@/components/route-viewer/format";
import type { TravelProfile } from "@/components/route-viewer/types";
import { ReviewsPanel, type GuideReview } from "./ReviewsPanel";
import { LockedRouteView } from "./LockedRouteView";
import { FavoriteHeart } from "@/components/FavoriteHeart";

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

  const toggleFavorite = useToggleFavorite(
    useCallback((_id: number, next: { isFavorited: boolean; favoritesCount: number }) => {
      setGuide((prev) => (prev ? { ...prev, ...next } : null));
    }, [])
  );

  const handleToggleFavorite = () => {
    if (!guide) return;
    // On the route itself, signing in brings the visitor straight back here
    if (!isAuthenticated) {
      handleLogin();
      return;
    }
    toggleFavorite(guide);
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
        <Link href="/travelPlans" className={journalButtonClass("primary")}>
          {isZh ? "返回精选路线" : "Back to routes"}
        </Link>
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
        <span className="font-round tabular-nums">{guide.views}</span>
      </span>
      {guide.isCodeGated && (
        <span className="hidden sm:inline-flex items-center gap-1 flex-shrink-0" title={isZh ? "兑换人数" : "Redeemed by"}>
          <KeyRound className="w-3 h-3" aria-hidden="true" />
          {isZh ? `${guide.redeemedCount} 人兑换` : `${guide.redeemedCount} redeemed`}
        </span>
      )}
    </>
  );

  const actions = (
    <>
      {guide.isOwner && guide.isCodeGated && (
        <button
          type="button"
          onClick={() => setPreviewAsVisitor((v) => !v)}
          aria-pressed={previewAsVisitor}
          className={cn(
            headerButton,
            "gap-1.5",
            // Phones get the toggle in the menu while unlocked, and as the header button while previewing
            previewAsVisitor ? "flex !bg-butter/[0.35]" : "hidden sm:flex"
          )}
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          {previewAsVisitor ? (isZh ? "退出访客视角" : "Exit preview") : isZh ? "预览访客视角" : "Visitor preview"}
        </button>
      )}
      {guide.isOwner && (
        <Link href={`/createTravelPlan?packetId=${guide.id}`} className={cn(headerButton, "hidden sm:inline-flex gap-1")}>
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
          {isZh ? "编辑" : "Edit"}
        </Link>
      )}
      <button
        type="button"
        onClick={handleShare}
        className={headerIconButton}
        title={isZh ? "分享路线" : "Share route"}
        aria-label={isZh ? "分享路线" : "Share route"}
      >
        <Share2 className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={handleToggleFavorite}
        aria-label={isZh ? "收藏" : "Save to favorites"}
        aria-pressed={guide.isFavorited}
        className={cn(headerButton, "w-11 sm:w-auto !px-0 sm:!px-3 gap-1")}
      >
        <FavoriteHeart on={guide.isFavorited} className="w-4 h-4" />
        <span className="hidden sm:inline text-xs">{guide.isFavorited ? (isZh ? "已收藏" : "Saved") : isZh ? "收藏" : "Favorite"}</span>
      </button>
      {unlocked && guide.canClone && (
        <JournalButton
          variant="primary"
          size="sm"
          onClick={() => setSaveOpen(true)}
          className="hidden sm:inline-flex !min-h-0 h-10 !px-3 !rounded-card text-xs gap-1.5"
        >
          <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
          {isZh ? "保存副本" : "Save a copy"}
        </JournalButton>
      )}
      {/* Phones: one menu keeps the title readable */}
      {unlocked && (guide.canClone || guide.isOwner) && (
        <Menubar className="sm:hidden h-11 p-0 border-0 bg-transparent">
          <MenubarMenu>
            <MenubarTrigger
              aria-label={isZh ? "更多操作" : "More actions"}
              className={cn(headerIconButton, "focus:bg-paper data-[state=open]:bg-butter/[0.35] focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep")}
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </MenubarTrigger>
            <MenubarContent align="end" className="j-paper rounded-card border-[1.5px] border-ink/25 shadow-lift">
              {guide.canClone && (
                <MenubarItem onSelect={() => setSaveOpen(true)} className="h-11 gap-2.5">
                  <BookmarkPlus className="w-4 h-4 text-peach-deep" aria-hidden="true" />
                  {isZh ? "保存副本" : "Save a copy"}
                </MenubarItem>
              )}
              {guide.isOwner && (
                <MenubarItem onSelect={() => router.push(`/createTravelPlan?packetId=${guide.id}`)} className="h-11 gap-2.5">
                  <Pencil className="w-4 h-4 text-ink-muted" aria-hidden="true" />
                  {isZh ? "编辑" : "Edit"}
                </MenubarItem>
              )}
              {guide.isOwner && guide.isCodeGated && (
                <MenubarItem onSelect={() => setPreviewAsVisitor(true)} className="h-11 gap-2.5">
                  <Lock className="w-4 h-4 text-ink-muted" aria-hidden="true" />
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
        <div className="rounded-card bg-paper-warm border-[1.5px] border-dashed border-ink/25 p-3.5 space-y-1.5">
          <CreatorLink creator={guide.creator} className="text-sm" />
          {creatorProfile?.bio && <p className="text-xs text-ink-soft leading-relaxed">{creatorProfile.bio}</p>}
          {contact && (
            <p className="text-xs text-ink-soft">
              {isZh ? "联系方式：" : "Contact: "}
              <span className="font-semibold text-ink select-all break-all">{contact}</span>
            </p>
          )}
          {!contact && !guide.isOwner && <ContactLoginPrompt className="text-xs" />}
        </div>
      </ReviewsPanel>
    ),
  };

  const footer =
    guide.canClone ? (
      <JournalButton variant="primary" onClick={() => setSaveOpen(true)} className="sm:hidden w-full mt-1">
        <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
        {isZh ? "保存副本" : "Save a copy"}
      </JournalButton>
    ) : undefined;

  return (
    <>
      <RouteViewer
        routeId={guide.id}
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
