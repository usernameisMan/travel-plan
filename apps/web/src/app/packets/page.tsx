"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { JournalButton, Paper, Washi, journalButtonClass } from "@/components/journal";
import { ShareModeBadge } from "@/components/ShareModeBadge";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { Plus, MapPin, Calendar, Clock, Copy as CopyIcon, Edit3, Trash2, Search, X, ListChecks, Map as MapIcon, SearchX, Ticket, Ban } from "lucide-react";
import { QuickPinsManager } from "@/components/QuickPinsManager";
import { MySubscriptions } from "@/components/MySubscriptions";
import { RedeemCodeButton } from "@/components/RedeemCodeButton";
import { ShareManagerDialog } from "@/components/ShareManagerDialog";
import { getShareMode } from "@/lib/access";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageGuide } from "@/components/PageGuide";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import { SignInGate } from "@/components/SignInGate";
import { CreatorLink } from "@/components/CreatorLink";
import { dayCount, stopCount } from "@/components/route-viewer/format";
import type { CreatorRef } from "@/lib/creators";

interface Packet {
  id: string;
  title: string;
  description?: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  itineraryDays?: any[];
  createdAt?: string;
  updatedAt?: string;
  shareCode?: string;
  shareType?: string;
  shareViews?: number;
  isPublic?: boolean;
  cost?: string;
  currencyCode?: string;
  coverImgUrl?: string;
  creatorContact?: string;
  days?: number;
  places?: number;
  previewCoords?: Array<[number, number]>;
  /** Someone else's route, unlocked with a code: view only */
  isRedeemed?: boolean;
  accessExpiresAt?: string | null;
  /** Creator of a redeemed route */
  creator?: CreatorRef | null;
  /** Set when this plan is a saved copy of someone else's route */
  copiedFrom?: { name: string; creator: CreatorRef | null } | null;
  /** Set when an admin took the route down: it cannot be shared, and only an admin can lift it */
  adminDisabledAt?: string | null;
}

const getViewHref = (packet: Packet) =>
  packet.isRedeemed ? `/travelPlans/${packet.id}` : `/packets/${packet.id}/view`;

const getTime = (date?: string) => (date ? new Date(date).getTime() || 0 : 0);

const PacketsPage = () => {
  const { isAuthenticated, isLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [packets, setPackets] = useState<Packet[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [deletingPacket, setDeletingPacket] = useState<Packet | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [sharingId, setSharingId] = useState<string | null>(null);
  const [showQuickPinsModal, setShowQuickPinsModal] = useState(false);

  const fetchPackets = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await loadWithOfflineCopy("list", async () => {
        // Ensure token exists in store with retry logic
        let token = useAuthStore.getState().token;
        if (!token) {
          try {
            token = await getAccessTokenSilently({
              cacheMode: 'on'  // Use cached token if available
          });
          useAuthStore.getState().setToken(token);
        } catch (tokenError: any) {
          console.error("Failed to get access token:", tokenError);
          const code = tokenError?.error;
          const msg = String(tokenError?.message || "");
          if (
            code === "login_required" ||
            code === "consent_required" ||
            code === "invalid_grant" ||
            code === "missing_refresh_token" ||
            msg.includes("Missing Refresh Token")
          ) {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("auth-unauthorized"));
            }
          }
          throw tokenError;
        }
      }

      return (await http.get("/api/packets")) as any;
      });
      
      if (response && response.data) {
        const owned: Packet[] = response.data.map((item: any) => ({ ...item, title: item.name }));
        const redeemed: Packet[] = (response.redeemed || [])
          // The copy kept for offline use can outlive a 1-day code
          .filter((item: any) => !item.accessExpiresAt || getTime(item.accessExpiresAt) > Date.now())
          .map((item: any) => ({ ...item, title: item.name, createdAt: item.redeemedAt, isRedeemed: true }));
        setPackets([...owned, ...redeemed].sort((a, b) => getTime(b.createdAt) - getTime(a.createdAt)));
      } else {
        setPackets([]);
      }
    } catch (error) {
      console.error("Error fetching packets:", error);
      setError(getLoadErrorKind(error));
      setPackets([]);
    } finally {
      setLoading(false);
    }
  }, [getAccessTokenSilently]);

  useEffect(() => {
    // Without a connection the session may not load either; the saved copy still can
    if (!isLoading && (isAuthenticated || !navigator.onLine)) {
      // fetchPackets gets the token itself when TokenGuard has not stored it yet
      fetchPackets();
    }
  }, [isAuthenticated, isLoading, fetchPackets]);

  const formatDate = (dateString?: string) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString(
      language === "zh" ? "zh-CN" : "en-US",
      {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }
    );
  };

  const formatExpiry = (dateString: string) =>
    new Date(dateString).toLocaleString(language === "zh" ? "zh-CN" : "en-US", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const getDaysCount = (packet: Packet) => {
    // Priority: use backend calculated value if available
    if (typeof packet.days === 'number') {
      return packet.days;
    }
    // Fallback: calculate from itineraryDays if available
    if (packet.itineraryDays && Array.isArray(packet.itineraryDays)) {
      return packet.itineraryDays.length;
    }
    return 0;
  };

  const getMarkersCount = (packet: Packet) => {
    // Priority: use backend calculated value if available
    if (typeof packet.places === 'number') {
      return packet.places;
    }
    // Fallback: calculate from itineraryDays if available
    if (packet.itineraryDays && Array.isArray(packet.itineraryDays)) {
      return packet.itineraryDays.reduce((total, day) => {
        return total + (day.markers ? day.markers.length : 0);
      }, 0);
    }
    return 0;
  };

  const handleDeletePacket = async (packet: Packet) => {
    if (!packet.id) return;

    try {
      setDeleteLoading(true);
      setDeleteError(null);

      let token = useAuthStore.getState().token;
      if (!token) {
        try {
          token = await getAccessTokenSilently({ cacheMode: 'on' });
          useAuthStore.getState().setToken(token);
        } catch (tokenError) {
          console.error("Failed to get access token:", tokenError);
          setDeleteError(t.authenticationFailed);
          return;
        }
      }

      await http.delete(`/api/packets/${packet.id}`);
      setPackets(prev => prev.filter(p => p.id !== packet.id));
      setDeletingPacket(null);
    } catch (error) {
      console.error("Error deleting packet:", error);
      if (error instanceof Error && error.message.includes('404')) {
        setPackets(prev => prev.filter(p => p.id !== packet.id));
        setDeletingPacket(null);
      } else {
        setDeleteError(language === "zh" ? "删除失败，请稍后重试" : "Could not delete. Try again later");
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const searchTerm = searchQuery.trim().toLowerCase();
  const visiblePackets = searchTerm
    ? packets.filter((p) =>
        [p.title, p.description, p.destination].some((text) => (text || "").toLowerCase().includes(searchTerm))
      )
    : packets;

  // Progress for the guide's checklist: make a route, share it, code-gate it for codes
  const ownPackets = packets.filter((p) => !p.isRedeemed);
  const guideProgress = [
    ownPackets.length > 0,
    ownPackets.some((p) => getShareMode(p) !== "private"),
    ownPackets.some((p) => getShareMode(p) === "code_gated"),
  ];
  // A few cards in a wide grid leave most of the row empty, so keep them at a readable width
  const gridClass =
    visiblePackets.length <= 2
      ? "grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 max-w-4xl stagger-in"
      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 stagger-in";
  const deletingMode = deletingPacket ? getShareMode(deletingPacket) : "private";

  if (!isLoading && !isAuthenticated && packets.length === 0 && error !== "network") {
    return (
      <SignInGate title={t.loginRequired} text={t.loginRequiredMessage} />
    );
  }

  const isZh = language === "zh";
  const iconButton =
    "h-11 w-11 flex-shrink-0 flex items-center justify-center rounded-control transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";
  const textLink =
    "tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep";

  return (
    <div className="j-mat w-full min-h-screen">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 pb-[calc(7rem+env(safe-area-inset-bottom,0px))]">
        {/* Header on the mat: the primary action stays on the first row on phones too */}
        <div className="mb-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-3xl sm:text-4xl leading-tight text-ink [text-wrap:balance]">{t.myTravelPlans}</h1>
              <p className="text-sm text-ink-soft mt-1.5">{t.managePlansSubtitle}</p>
            </div>
            <Link href="/createTravelPlan" className={journalButtonClass("primary", "md", "shrink-0 px-4 sm:px-5")}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t.createNewPlan}
            </Link>
          </div>
          <div className="flex items-center gap-2">
            {packets.length > 0 && (
              <div className="relative flex-1 min-w-0 sm:max-w-xs">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={isZh ? "搜索路线" : "Search routes"}
                  placeholder={isZh ? "搜索路线…" : "Search routes…"}
                  className="j-field min-h-[44px] pl-10 pr-11 text-base sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={isZh ? "清空搜索" : "Clear search"}
                    className={cn(iconButton, "absolute right-0.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink")}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            <div className={cn("flex items-center gap-2 shrink-0", packets.length > 0 && "sm:ml-auto")}>
              {/* Secondary: icon only on phones, so the row fits beside the search box */}
              <JournalButton
                variant="paper"
                onClick={() => setShowQuickPinsModal(true)}
                aria-label={isZh ? "快捷标记" : "Quick Pins"}
                className="w-11 sm:w-auto px-0 sm:px-4 shrink-0"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{isZh ? "快捷标记" : "Quick Pins"}</span>
              </JournalButton>
              <RedeemCodeButton onRedeemed={fetchPackets} />
            </div>
          </div>
        </div>

        {/* Once there is a route of their own, the guide shrinks to one line of progress */}
        <PageGuide page="packets" className="mb-6" progress={guideProgress} compact={ownPackets.length > 0} />

        <MySubscriptions reloadKey={packets} activeOnly className="mb-6" />

        {/* Only redeemed routes: the empty state never shows, so offer making one here */}
        {!loading && !error && packets.length > 0 && packets.every((p) => p.isRedeemed) && (
          <Paper className="mb-6 px-4 py-3 shadow-card flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
            <span>{isZh ? "下面都是兑换来的路线，你还没有自己做的路线。" : "Everything below is redeemed. You have not made a route of your own yet."}</span>
            <Link href="/createTravelPlan" className={textLink}>
              {isZh ? "做一条自己的路线" : "Make your own route"}
            </Link>
          </Paper>
        )}

        {/* Content */}
        {loading ? (
          <div
            role="status"
            aria-label={t.loadingPlans}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
          >
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="j-paper rounded-card shadow-card overflow-hidden motion-safe:animate-pulse">
                <div className="aspect-[30/13] bg-mat" />
                <div className="p-4 space-y-3">
                  <div className="h-4 w-20 rounded-code border-[1.5px] border-dashed border-ink/20" />
                  <div className="h-5 bg-ink/10 rounded w-3/4" />
                  <div className="h-3 bg-ink/5 rounded w-full" />
                  <div className="h-11 border-[1.5px] border-dashed border-ink/15 rounded-control w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <LoadError kind={error} onRetry={fetchPackets} className="h-auto py-10" />
        ) : packets.length === 0 ? (
          <Paper className="relative text-center px-5 pt-14 pb-12 sm:px-10 max-w-2xl mx-auto mt-4">
            <Washi pattern="stripe" className="-top-4 left-1/2 w-32 -translate-x-1/2 -rotate-3" />
            <MapIcon className="w-10 h-10 text-mint-deep mx-auto mb-4" aria-hidden="true" />
            <h2 className="font-display text-2xl sm:text-3xl text-ink mb-2">{t.noPlansYet}</h2>
            <p className="text-sm text-ink-soft leading-relaxed mb-6 max-w-md mx-auto">
              {t.noPlansMessage}
            </p>
            <Link href="/createTravelPlan" className={journalButtonClass("primary", "md", "px-6")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t.createFirstPlan}
            </Link>
          </Paper>
        ) : visiblePackets.length === 0 ? (
          <Paper className="text-center px-5 py-14 max-w-2xl mx-auto mt-4 shadow-card">
            <SearchX className="w-10 h-10 text-ink-muted mx-auto mb-4" aria-hidden="true" />
            <h2 className="font-display text-2xl text-ink mb-2 break-words">
              {isZh ? `没有找到「${searchQuery.trim()}」` : `No routes match "${searchQuery.trim()}"`}
            </h2>
            <JournalButton variant="paper" onClick={() => setSearchQuery("")} className="mt-3">
              {isZh ? "清空搜索" : "Clear search"}
            </JournalButton>
          </Paper>
        ) : (
          <ul className={gridClass}>
            {visiblePackets.map((packet) => {
                const mapCoverUrl = getStaticMapCoverUrl(packet.previewCoords, { padding: 36 });
                const shareMode = getShareMode(packet);
                const disabled = !packet.isRedeemed && Boolean(packet.adminDisabledAt);
                const sourceCreator = packet.isRedeemed ? packet.creator : packet.copiedFrom?.creator;
                return (
              <li
                key={packet.id}
                className="group j-paper rounded-card shadow-card flex flex-col transition-shadow duration-300 ease-out-expo hover:shadow-lift"
              >
                {/* Someone else's route, taped into this list: it reads differently from the user's own at a glance */}
                {packet.isRedeemed && <Washi pattern="mint" className="-top-3 left-4 w-20 -rotate-6" />}
                {/* Static map cover. Its box has the image's own ratio (600x260), so the Mapbox logo and
                    attribution in the corners are never cropped */}
                <Link
                  href={getViewHref(packet)}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="block relative aspect-[30/13] w-full overflow-hidden rounded-t-card bg-mat"
                >
                  {mapCoverUrl && !failedCovers[packet.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mapCoverUrl}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={() =>
                        setFailedCovers((prev) => ({ ...prev, [packet.id]: true }))
                      }
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <MapPin className="h-8 w-8 text-mint-deep/60" aria-hidden="true" />
                    </div>
                  )}
                </Link>

                <div className="px-4 pt-3.5 pb-2">
                  {/* Status first, so a column of cards can be scanned by it */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    {packet.isRedeemed ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-code border-[1.5px] border-peach-deep/70 bg-peach/10 px-2 py-0.5 text-micro font-bold tracking-wide text-peach-deep">
                        {packet.accessExpiresAt ? <Clock className="h-3 w-3" aria-hidden="true" /> : <Ticket className="h-3 w-3" aria-hidden="true" />}
                        {packet.accessExpiresAt
                          ? `${isZh ? "有效至" : "Until"} ${formatExpiry(packet.accessExpiresAt)}`
                          : isZh
                          ? "已兑换"
                          : "Redeemed"}
                      </span>
                    ) : disabled ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-code border-[1.5px] border-peach-deep/70 bg-peach/10 px-2 py-0.5 text-micro font-bold tracking-wide text-peach-deep">
                        <Ban className="h-3 w-3" aria-hidden="true" />
                        {t.routeDisabledBadge}
                      </span>
                    ) : (
                      <ShareModeBadge
                        mode={shareMode}
                        isZh={isZh}
                        label={shareMode === "private" ? (isZh ? "还没分享" : "Not shared") : undefined}
                      />
                    )}
                    <span className="tabular-nums">{dayCount(getDaysCount(packet), isZh)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{stopCount(getMarkersCount(packet), isZh)}</span>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-ink overflow-hidden">
                    <Link
                      href={getViewHref(packet)}
                      className="line-clamp-1 decoration-ink/40 underline-offset-2 group-hover:underline focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep rounded-sm"
                    >
                      {packet.title || t.untitledPlan}
                    </Link>
                  </h2>
                  {packet.description && (
                    <p className="text-xs text-ink-soft line-clamp-2 mt-1 leading-relaxed">
                      {packet.description}
                    </p>
                  )}
                  {disabled && (
                    <p role="note" className="mt-2 rounded-control border-[1.5px] border-dashed border-peach-deep/60 bg-peach/10 px-2.5 py-1.5 text-xs leading-relaxed text-peach-deep">
                      {t.routeDisabledNotice}
                    </p>
                  )}
                  {/* Whose route it was: redeemed routes and saved copies lead back to their creator */}
                  {sourceCreator?.id && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-ink-muted min-w-0">
                      {!packet.isRedeemed && <CopyIcon className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      <span className="shrink-0">
                        {packet.isRedeemed
                          ? isZh ? "创作者" : "By"
                          : isZh ? "保存自" : "Saved from"}
                      </span>
                      <CreatorLink creator={sourceCreator} className="text-xs" />
                    </p>
                  )}
                </div>

                <div className="px-4 pt-1 pb-3.5 flex-1 flex flex-col justify-end space-y-3">
                  {packet.createdAt && (
                    <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" aria-hidden="true" />
                        {packet.isRedeemed ? (isZh ? "兑换于" : "Redeemed on") : t.createdOn}{" "}
                        <span className="tabular-nums">{formatDate(packet.createdAt)}</span>
                      </span>
                      {!packet.isRedeemed && !disabled && shareMode !== "private" && (
                        <span>
                          {"· "}
                          <span className="font-round text-sm font-semibold tabular-nums text-ink">{packet.shareViews || 0}</span>
                          {isZh ? " 次浏览" : (packet.shareViews || 0) === 1 ? " view" : " views"}
                        </span>
                      )}
                      {!packet.isRedeemed && !disabled && shareMode === "code_gated" && (
                        <Link href={`/creator?guide=${packet.id}`} className={textLink}>
                          {isZh ? "生成分享码" : "Create codes"}
                        </Link>
                      )}
                      {!packet.isRedeemed && !disabled && shareMode === "private" && (
                        <button type="button" onClick={() => setSharingId(packet.id)} className={textLink}>
                          {isZh ? "选分享方式" : "Choose sharing"}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Action bar: View + Sharing, then compact Edit/Delete */}
                  <div className="flex items-center gap-1.5 pt-3 border-t-[1.5px] border-dashed border-ink/20">
                    <Link href={getViewHref(packet)} className={journalButtonClass("paper", "md", "flex-1 px-2 text-sm")}>
                      {isZh ? "查看路线" : t.view}
                    </Link>
                    {!packet.isRedeemed && (
                      <>
                        {!disabled && (
                          <JournalButton
                            variant="paper"
                            onClick={() => setSharingId(packet.id)}
                            className="flex-1 px-2 text-sm"
                          >
                            {isZh ? "分享方式" : "Sharing"}
                          </JournalButton>
                        )}
                        <Link
                          href={`/createTravelPlan?packetId=${packet.id}`}
                          title={t.edit}
                          aria-label={t.edit}
                          className={cn(iconButton, "text-ink-soft hover:text-ink hover:bg-butter/25")}
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeletingPacket(packet)}
                          title={t.delete}
                          aria-label={t.delete}
                          className={cn(iconButton, "text-ink-muted hover:text-peach-deep hover:bg-peach/10")}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
                );
              })}
          </ul>
        )}
      </div>

      <ShareManagerDialog
        packet={packets.find((p) => p.id === sharingId) || null}
        open={sharingId !== null}
        onOpenChange={(open) => !open && setSharingId(null)}
        onSaved={(update) =>
          setPackets((prev) =>
            prev.map((p) =>
              p.id === sharingId ? { ...p, ...update, title: update.name ?? p.title } : p
            )
          )
        }
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingPacket} onOpenChange={() => { if (deleteLoading) return; setDeletingPacket(null); setDeleteError(null); }}>
        <DialogContent className="j-paper border-0 bg-paper rounded-sheet shadow-sheet sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-normal text-ink">{t.confirmDeleteTitle}</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <p className="text-sm text-ink-soft">
              {isZh ? "将删除「" : "This deletes “"}
              <span className="font-bold text-ink break-words">{deletingPacket?.title || t.untitledPlan}</span>
              {isZh ? "」。" : "”. "}{t.confirmDeleteWarning}
            </p>
            {/* What readers lose: the decision is about them, not only about this list */}
            {deletingMode !== "private" && (
              <p className="text-sm text-peach-deep bg-peach/10 border-[1.5px] border-peach-deep/40 rounded-card px-3 py-2">
                {deletingMode === "code_gated"
                  ? isZh
                    ? "它会从精选路线下架，路线链接打不开，还没用掉的分享码也无法再兑换；正在用 1 日码或阅读订阅看它的读者会立刻看不到。兑换过永久卡的读者手里的副本不受影响。"
                    : "It leaves Routes, its link stops working and unused codes can no longer be redeemed. Readers on a 1-day code or a subscription lose it at once. Copies saved with permanent codes are not affected."
                  : deletingMode === "free"
                  ? isZh
                    ? "它会从精选路线下架，已经发出的链接打不开，收藏它的人也看不到了。"
                    : "It leaves Routes, links you sent stop working and people who saved it to favorites lose it."
                  : isZh
                  ? "已经发出的分享链接会打不开。"
                  : "Share links you sent will stop working."}
              </p>
            )}
            {deleteError && (
              <p role="alert" className="text-sm text-peach-deep mt-3 bg-peach/10 rounded-card px-3 py-2">{deleteError}</p>
            )}
          </div>
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <JournalButton
              variant="paper"
              onClick={() => { setDeletingPacket(null); setDeleteError(null); }}
              disabled={deleteLoading}
              className="flex-1"
            >
              {t.cancel}
            </JournalButton>
            <JournalButton
              variant="danger"
              onClick={() => deletingPacket && handleDeletePacket(deletingPacket)}
              loading={deleteLoading}
              className="flex-1"
            >
              {deleteLoading ? t.deleting : t.confirmDeleteBtn}
            </JournalButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Pins List */}
      <QuickPinsManager
        variant="fab"
        open={showQuickPinsModal}
        onOpenChange={setShowQuickPinsModal}
      />
    </div>
  );
};

export default PacketsPage;
