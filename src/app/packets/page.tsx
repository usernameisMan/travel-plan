"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { Plus, MapPin, Calendar, Clock, Copy as CopyIcon, Edit3, Trash2, Search, X, KeyRound, Globe, Link2, ListChecks, Lock, Map as MapIcon, SearchX, Ticket } from "lucide-react";
import { QuickPinsManager } from "@/components/QuickPinsManager";
import { MySubscriptions } from "@/components/MySubscriptions";
import { RedeemCodeButton } from "@/components/RedeemCodeButton";
import { ShareManagerDialog } from "@/components/ShareManagerDialog";
import { getAccessLabel, getShareMode } from "@/lib/access";
import { plural } from "@/lib/plural";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageGuide } from "@/components/PageGuide";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import { LoginLink } from "@/components/LoginLink";
import { CreatorLink } from "@/components/CreatorLink";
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
      ? "grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 max-w-4xl"
      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6";
  const deletingMode = deletingPacket ? getShareMode(deletingPacket) : "private";

  if (!isLoading && !isAuthenticated && packets.length === 0 && error !== "network") {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center p-8 bg-white rounded-3xl max-w-md mx-4 border border-brand-100">
          <Lock className="w-10 h-10 text-brand-600 mx-auto mb-5" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t.loginRequired}</h1>
          <p className="text-gray-600 mb-6">{t.loginRequiredMessage}</p>
          <LoginLink className="inline-flex items-center justify-center bg-brand-600 hover:bg-brand-700 text-white px-8 h-11 rounded-xl font-semibold transition-colors">
            {t.goToLogin}
          </LoginLink>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))]">
        {/* Header: the primary action stays on the first row on phones too */}
        <div className="mb-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">{t.myTravelPlans}</h1>
              <p className="text-sm text-gray-600 mt-1.5">{t.managePlansSubtitle}</p>
            </div>
            <Button asChild className="bg-brand-600 hover:bg-brand-700 text-white px-4 sm:px-5 h-11 rounded-xl font-semibold flex items-center gap-1.5 shrink-0">
              <Link href="/createTravelPlan">
                <Plus className="h-5 w-5" aria-hidden="true" />
                {t.createNewPlan}
              </Link>
            </Button>
          </div>
          <div className="flex items-center gap-2">
            {packets.length > 0 && (
              <div className="relative flex-1 min-w-0 sm:max-w-xs">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={language === "zh" ? "搜索路线" : "Search routes"}
                  placeholder={language === "zh" ? "搜索路线…" : "Search routes…"}
                  className="pl-9 pr-9 h-11 bg-white border-gray-300 rounded-xl"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={language === "zh" ? "清空搜索" : "Clear search"}
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-2 rounded-lg text-gray-500 hover:text-gray-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            <div className={cn("flex items-center gap-2 shrink-0", packets.length > 0 && "sm:ml-auto")}>
              {/* Secondary: icon only on phones, so the row fits beside the search box */}
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowQuickPinsModal(true)}
                aria-label={language === "zh" ? "快捷标记" : "Quick Pins"}
                className="inline-flex items-center gap-1.5 rounded-xl border-gray-200 text-gray-700 bg-white hover:bg-brand-50 w-11 sm:w-auto px-0 sm:px-4 h-11 font-semibold shrink-0"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{language === "zh" ? "快捷标记" : "Quick Pins"}</span>
              </Button>
              <RedeemCodeButton onRedeemed={fetchPackets} />
            </div>
          </div>
        </div>

        {/* Once there is a route of their own, the guide shrinks to one line of progress */}
        <PageGuide page="packets" className="mb-6" progress={guideProgress} compact={ownPackets.length > 0} />

        <MySubscriptions reloadKey={packets} activeOnly className="mb-6" />

        {/* Only redeemed routes: the empty state never shows, so offer making one here */}
        {!loading && !error && packets.length > 0 && packets.every((p) => p.isRedeemed) && (
          <div className="mb-6 rounded-2xl border border-gray-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-700">
            <span>{language === "zh" ? "下面都是兑换来的路线，你还没有自己做的路线。" : "Everything below is redeemed. You have not made a route of your own yet."}</span>
            <Link href="/createTravelPlan" className="font-semibold text-brand-700 hover:underline">
              {language === "zh" ? "做一条自己的路线" : "Make your own route"}
            </Link>
          </div>
        )}

        {/* Content */}
        {loading ? (
          <div
            role="status"
            aria-label={t.loadingPlans}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
          >
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="rounded-2xl bg-white border border-brand-100 overflow-hidden animate-pulse">
                <div className="aspect-[30/13] bg-brand-100/60" />
                <div className="p-4 space-y-3">
                  <div className="h-5 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-full" />
                  <div className="h-9 bg-gray-100 rounded-xl w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <LoadError kind={error} onRetry={fetchPackets} className="h-auto py-10" />
        ) : packets.length === 0 ? (
          <div className="text-center px-4 py-16 bg-white rounded-3xl border border-brand-100">
            <MapIcon className="w-10 h-10 text-brand-600 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-900 mb-2">{t.noPlansYet}</h2>
            <p className="text-sm text-gray-600 leading-relaxed mb-6 max-w-md mx-auto">
              {t.noPlansMessage}
            </p>
            <Button asChild className="bg-brand-600 hover:bg-brand-700 text-white px-6 h-11 rounded-xl font-semibold">
              <Link href="/createTravelPlan">
                <Plus className="h-4 w-4 mr-1.5" />
                {t.createFirstPlan}
              </Link>
            </Button>
          </div>
        ) : visiblePackets.length === 0 ? (
          <div className="text-center px-4 py-16 bg-white rounded-3xl border border-brand-100">
            <SearchX className="w-10 h-10 text-gray-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-900 mb-2 break-words">
              {language === "zh" ? `没有找到「${searchQuery.trim()}」` : `No routes match "${searchQuery.trim()}"`}
            </h2>
            <Button variant="outline" onClick={() => setSearchQuery("")} className="mt-3 h-11 rounded-xl">
              {language === "zh" ? "清空搜索" : "Clear search"}
            </Button>
          </div>
        ) : (
          <div className={gridClass}>
            {visiblePackets.map((packet) => {
                const mapCoverUrl = getStaticMapCoverUrl(packet.previewCoords, { padding: 36 });
                const shareMode = getShareMode(packet);
                const sourceCreator = packet.isRedeemed ? packet.creator : packet.copiedFrom?.creator;
                return (
              <Card
                key={packet.id}
                className="group relative overflow-hidden bg-white shadow-sm hover:shadow-md hover:shadow-brand-500/10 transition-shadow duration-200 border border-brand-100 hover:border-brand-200 rounded-2xl flex flex-col"
              >
                {/* Static map cover. Its box has the image's own ratio (600x260), so the Mapbox logo and
                    attribution in the corners are never cropped */}
                <Link href={getViewHref(packet)} className="block relative aspect-[30/13] w-full overflow-hidden bg-brand-50">
                  {mapCoverUrl && !failedCovers[packet.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mapCoverUrl}
                      alt={packet.title || t.untitledPlan}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={() =>
                        setFailedCovers((prev) => ({ ...prev, [packet.id]: true }))
                      }
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <MapPin className="h-8 w-8 text-brand-300" aria-hidden="true" />
                    </div>
                  )}
                  {/* Status badges */}
                  <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                    {packet.isRedeemed ? (
                      <div className="px-2.5 py-1 bg-white/95 text-gray-800 text-[11px] font-bold rounded-full shadow flex items-center gap-1">
                        {packet.accessExpiresAt ? <Clock className="h-3 w-3" /> : <Ticket className="h-3 w-3" />}
                        {packet.accessExpiresAt
                          ? `${language === "zh" ? "有效至" : "Until"} ${formatExpiry(packet.accessExpiresAt)}`
                          : language === "zh"
                          ? "已兑换"
                          : "Redeemed"}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "px-2.5 py-1 text-[11px] font-bold rounded-full shadow-sm flex items-center gap-1",
                          shareMode === "code_gated" ? "bg-brand-700 text-white" : "bg-white text-gray-800"
                        )}
                      >
                        {shareMode === "code_gated" ? (
                          <KeyRound className="h-3 w-3" aria-hidden="true" />
                        ) : shareMode === "link" ? (
                          <Link2 className="h-3 w-3" aria-hidden="true" />
                        ) : shareMode === "free" ? (
                          <Globe className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3 w-3" aria-hidden="true" />
                        )}
                        {shareMode === "private"
                          ? language === "zh"
                            ? "还没分享"
                            : "Not shared"
                          : getAccessLabel(shareMode, language === "zh")}
                      </div>
                    )}
                  </div>
                  {/* Compact stats overlay on cover */}
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-xs font-semibold">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-black/60">
                        {language === "zh" ? `${getDaysCount(packet)} ${t.days}` : plural(getDaysCount(packet), "day")}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-black/60">
                        {language === "zh" ? `${getMarkersCount(packet)} 个地点` : plural(getMarkersCount(packet), "place")}
                      </span>
                    </div>
                  </div>
                </Link>

                <CardHeader className="px-4 pb-2 pt-3.5 relative z-10">
                  <CardTitle className="text-base font-bold text-gray-900 overflow-hidden">
                    <Link
                      href={getViewHref(packet)}
                      className="line-clamp-1 group-hover:text-brand-600 transition-colors duration-200"
                    >
                      {packet.title || t.untitledPlan}
                    </Link>
                  </CardTitle>
                  {packet.description && (
                    <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed">
                      {packet.description}
                    </p>
                  )}
                  {/* Whose route it was: redeemed routes and saved copies lead back to their creator */}
                  {sourceCreator?.id && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-gray-500 min-w-0">
                      {!packet.isRedeemed && <CopyIcon className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      <span className="shrink-0">
                        {packet.isRedeemed
                          ? language === "zh" ? "创作者" : "By"
                          : language === "zh" ? "保存自" : "Saved from"}
                      </span>
                      <CreatorLink creator={sourceCreator} className="text-xs" />
                    </p>
                  )}
                </CardHeader>

                <CardContent className="px-4 pt-1 pb-3.5 relative z-10 flex-1 flex flex-col justify-end space-y-3">
                  {packet.createdAt && (
                    <div className="text-xs text-gray-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {packet.isRedeemed ? (language === "zh" ? "兑换于" : "Redeemed on") : t.createdOn}{" "}
                        {formatDate(packet.createdAt)}
                      </span>
                      {!packet.isRedeemed && shareMode !== "private" && (
                        <span className="tabular-nums">
                          {language === "zh" ? `· ${packet.shareViews || 0} 次浏览` : `· ${plural(packet.shareViews || 0, "view")}`}
                        </span>
                      )}
                      {!packet.isRedeemed && shareMode === "code_gated" && (
                        <Link href={`/creator?guide=${packet.id}`} className="tap-area font-semibold text-brand-700 hover:underline">
                          {language === "zh" ? "生成分享码" : "Create codes"}
                        </Link>
                      )}
                      {!packet.isRedeemed && shareMode === "private" && (
                        <button
                          type="button"
                          onClick={() => setSharingId(packet.id)}
                          className="tap-area font-semibold text-brand-700 hover:underline"
                        >
                          {language === "zh" ? "选分享方式" : "Choose sharing"}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Streamlined Action Bar: View + Sharing, then compact Edit/Delete */}
                  <div className="flex items-center gap-1.5 pt-2.5 border-t border-gray-100">
                    <Button asChild
                        size="sm"
                        className="flex-1 tap-area w-full h-9 px-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-semibold text-xs"
                      >
                      <Link href={getViewHref(packet)}>
                        {language === "zh" ? "查看路线" : t.view}
                      </Link>
                    </Button>
                    {!packet.isRedeemed && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSharingId(packet.id)}
                          className={cn(
                            "tap-area flex-1 h-9 px-2 rounded-xl font-semibold text-xs transition-colors",
                            shareMode === "private"
                              ? "border-gray-200 text-gray-700 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200"
                              : "border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100"
                          )}
                        >
                          {language === "zh" ? "分享管理" : "Sharing"}
                        </Button>
                        <Button asChild
                            variant="outline"
                            size="icon"
                            className="tap-area w-9 h-9 rounded-xl border-gray-200 text-gray-600 hover:bg-brand-50 hover:text-brand-600 hover:border-brand-200 transition-colors"
                            title={t.edit}
                            aria-label={t.edit}
                          >
                          <Link href={`/createTravelPlan?packetId=${packet.id}`}>
                            <Edit3 className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setDeletingPacket(packet)}
                          className="tap-area w-9 h-9 rounded-xl border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
                          title={t.delete}
                          aria-label={t.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
                );
              })}
          </div>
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
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{t.confirmDeleteTitle}</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-2">
            <p className="text-sm text-gray-700">
              {language === "zh" ? "将删除「" : "This deletes “"}
              <span className="font-semibold break-words">{deletingPacket?.title || t.untitledPlan}</span>
              {language === "zh" ? "」。" : "”. "}{t.confirmDeleteWarning}
            </p>
            {/* What readers lose: the decision is about them, not only about this list */}
            {deletingMode !== "private" && (
              <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">
                {deletingMode === "code_gated"
                  ? language === "zh"
                    ? "它会从精选路线下架，路线链接打不开，还没用掉的分享码也无法再兑换；正在用 1 日码或阅读订阅看它的读者会立刻看不到。兑换过永久卡的读者手里的副本不受影响。"
                    : "It leaves Routes, its link stops working and unused codes can no longer be redeemed. Readers on a 1-day code or a subscription lose it at once. Copies saved with permanent codes are not affected."
                  : deletingMode === "free"
                  ? language === "zh"
                    ? "它会从精选路线下架，已经发出的链接打不开，收藏它的人也看不到了。"
                    : "It leaves Routes, links you sent stop working and people who saved it to favorites lose it."
                  : language === "zh"
                  ? "已经发出的分享链接会打不开。"
                  : "Share links you sent will stop working."}
              </p>
            )}
            {deleteError && (
              <p className="text-sm text-red-600 mt-3 bg-red-50 rounded-lg px-3 py-2">{deleteError}</p>
            )}
          </div>
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <Button
              variant="outline"
              onClick={() => { setDeletingPacket(null); setDeleteError(null); }}
              disabled={deleteLoading}
              className="flex-1 min-h-[44px] rounded-xl"
            >
              {t.cancel}
            </Button>
            <Button
              onClick={() => deletingPacket && handleDeletePacket(deletingPacket)}
              disabled={deleteLoading}
              className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteLoading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  {t.deleting}
                </>
              ) : (
                t.confirmDeleteBtn
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Floating GPS Quick Pin & Quick Pins List */}
      <QuickPinsManager
        variant="fab"
        open={showQuickPinsModal}
        onOpenChange={setShowQuickPinsModal}
      />
    </div>
  );
};

export default PacketsPage; 