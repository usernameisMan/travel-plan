"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { Eye, KeyRound, Pencil, Share2 } from "lucide-react";
import { journalButtonClass } from "@/components/journal";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { SignInGate } from "@/components/SignInGate";
import { CreatorLink } from "@/components/CreatorLink";
import type { CreatorRef } from "@/lib/creators";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import { ShareManagerDialog } from "@/components/ShareManagerDialog";
import { getAccessLabel, getShareMode } from "@/lib/access";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { guessTransportMode } from "@/lib/transportGuess";
import { cn } from "@/lib/utils";
import { RouteViewer } from "@/components/route-viewer/RouteViewer";
import { AccessBadge, ViewerHeader, headerButton } from "@/components/route-viewer/ViewerHeader";
import { normalizeDays, routeText } from "@/components/route-viewer/normalize";
import { dayCount, stopCount } from "@/components/route-viewer/format";
import type { TravelProfile } from "@/components/route-viewer/types";

interface PacketDetail {
  id: number;
  name: string;
  description?: string;
  shareCode?: string | null;
  shareType?: string;
  shareViews?: number;
  isPublic?: boolean;
  cost?: string | null;
  coverImgUrl?: string | null;
  creatorContact?: string;
  /** Set on saved copies: whose route this was */
  originalCreator?: CreatorRef | null;
  itineraryDays?: unknown[];
  /** Set when an admin took the route down: it cannot be shared, and only an admin can lift it */
  adminDisabledAt?: string | null;
}

const ViewPacketPage = () => {
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently } = useAuth0();
  const params = useParams();
  const router = useRouter();
  const packetId = params.id as string;
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const t = useTranslation(language);

  const [packet, setPacket] = useState<PacketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  // One share dialog for every place a route is shared from
  const [shareOpen, setShareOpen] = useState(false);

  const ensureToken = useCallback(async () => {
    let token = useAuthStore.getState().token;
    if (!token) {
      token = await getAccessTokenSilently({ cacheMode: "on" });
      useAuthStore.getState().setToken(token);
    }
    return token;
  }, [getAccessTokenSilently]);

  const fetchPacket = useCallback(async () => {
    if (!packetId) return;
    try {
      setLoading(true);
      setError(null);
      const response = await loadWithOfflineCopy(`packet:${packetId}`, async () => {
        await ensureToken();
        return (await http.get(`/api/packets/${packetId}`)) as any;
      });
      if (response?.data) setPacket(response.data);
      else setError("notFound");
    } catch (err) {
      console.error("Error fetching packet:", err);
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [packetId, ensureToken]);

  useEffect(() => {
    if (authLoading) return;
    // Without a connection the session may not load either; the saved copy still can
    if (isAuthenticated || !navigator.onLine) fetchPacket();
  }, [isAuthenticated, authLoading, fetchPacket]);

  useDocumentTitle(packet?.name);

  const days = useMemo(() => normalizeDays(packet?.itineraryDays), [packet?.itineraryDays]);

  if (!authLoading && !isAuthenticated && !packet && !error) {
    return (
      <SignInGate
        title={isZh ? "登录后查看这条路线" : "Sign in to see this route"}
        text={isZh ? "这是你账号里的路线，登录后才能打开。" : "This route is in your account. Sign in to open it."}
      />
    );
  }

  if (loading || authLoading) {
    return <TripDetailSkeleton label={isZh ? "正在加载路线" : "Loading route"} />;
  }

  if (error || !packet) {
    return (
      <LoadError
        kind={error || "notFound"}
        notFoundTitle={isZh ? "找不到这条路线" : "Route not found"}
        notFoundText={
          isZh
            ? "它可能已被删除，或者属于另一个账号。如果这是别人分享给你的路线，可以在精选路线里打开。"
            : "It may have been deleted, or it belongs to another account. If someone shared this route with you, open it in Routes."
        }
        onRetry={fetchPacket}
      >
        <Link href={`/travelPlans/${packetId}`} className={journalButtonClass("primary")}>
          {isZh ? "在精选路线中打开" : "Open in Routes"}
        </Link>
        <button type="button" className={journalButtonClass("paper")} onClick={() => router.push("/packets")}>
          {isZh ? "回到我的路线" : "Back to my routes"}
        </button>
      </LoadError>
    );
  }

  const mode = getShareMode(packet);
  const disabled = Boolean(packet.adminDisabledAt);
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);

  const header = (
    <ViewerHeader
      title={packet.name}
      backLabel={isZh ? "返回我的路线" : "Back to my routes"}
      backHref="/packets"
      badge={
        disabled ? (
          <AccessBadge tone="gated">{t.routeDisabledBadge}</AccessBadge>
        ) : (
          <AccessBadge tone={mode === "code_gated" ? "gated" : mode === "private" ? "neutral" : "free"}>
            {mode === "private" ? (isZh ? "还没分享" : "Not shared") : getAccessLabel(mode, isZh)}
          </AccessBadge>
        )
      }
      meta={
        <>
          <CreatorLink creator={packet.originalCreator} className="min-w-[4.5rem] max-w-[11rem] flex-shrink" />
          <span className="flex-shrink-0">
            {dayCount(days.length, isZh)} · {stopCount(totalStops, isZh)}
          </span>
        </>
      }
      actions={
        <>
          <Link href={`/createTravelPlan?packetId=${packet.id}`} className={cn(headerButton, "gap-1")}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {isZh ? "编辑" : "Edit"}
          </Link>
          {!disabled && (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className={cn(headerButton, "gap-1", mode !== "private" && "!bg-mint/[0.14] !border-mint-deep text-mint-deep")}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {isZh ? "分享" : "Share"}
            </button>
          )}
        </>
      }
    />
  );

  // What readers get, said where the owner looks at the route
  const intro = disabled ? (
    <div
      role="note"
      className="mx-3 mt-3 rounded-card border-[1.5px] border-dashed border-peach-deep/60 bg-peach/10 px-3 py-2.5 text-xs leading-relaxed text-peach-deep"
    >
      <p className="font-bold">{t.routeDisabledBadge}</p>
      <p className="mt-1">{t.routeDisabledNotice}</p>
    </div>
  ) : (
    <div className="mx-3 mt-3 rounded-card border-[1.5px] border-dashed border-ink/25 bg-paper-warm px-3 py-2.5 text-xs text-ink-soft space-y-1.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold text-ink">
          {mode === "private" ? (isZh ? "只有你能看到" : "Only you can see it") : getAccessLabel(mode, isZh)}
        </span>
        {mode !== "private" && (
          <span className="inline-flex items-center gap-1 text-ink-muted">
            <Eye className="w-3 h-3" aria-hidden="true" />
            {isZh ? `${packet.shareViews || 0} 次浏览` : `${packet.shareViews || 0} views`}
          </span>
        )}
      </p>
      <p className="text-ink-soft leading-relaxed">
        {mode === "private"
          ? isZh
            ? "分享出去后，读者可以在地图上看完整路线。"
            : "Share it and readers can follow the whole route on the map."
          : mode === "code_gated"
          ? isZh
            ? "读者兑换分享码后才能看到站点。"
            : "Readers see the stops after redeeming a code."
          : mode === "link"
          ? isZh
            ? "拿到链接的人都能打开，不会出现在精选路线里。"
            : "Anyone with the link can open it; it is not listed in Routes."
          : isZh
          ? "所有人都能在精选路线里看到它。"
          : "Everyone can find it in Routes."}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <button type="button" onClick={() => setShareOpen(true)} className="tap-area font-semibold text-mint-deep hover:underline underline-offset-2">
          {mode === "private" ? (isZh ? "分享这条路线" : "Share this route") : isZh ? "管理分享" : "Manage sharing"}
        </button>
        {mode === "code_gated" && (
          <Link href="/creator" className="tap-area inline-flex items-center gap-1 font-semibold text-mint-deep hover:underline underline-offset-2">
            <KeyRound className="w-3 h-3" aria-hidden="true" />
            {isZh ? "去生成分享码" : "Make share codes"}
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <>
      <RouteViewer
        days={days}
        description={packet.description}
        initialProfile={guessTransportMode(routeText(packet.name, packet.description, days)) as TravelProfile}
        header={header}
        intro={intro}
        layerPrefix="view-route"
      />
      <ShareManagerDialog
        packet={packet}
        open={shareOpen && !disabled}
        onOpenChange={setShareOpen}
        onSaved={(update) => setPacket((prev) => (prev ? { ...prev, ...update } : prev))}
      />
    </>
  );
};

export default ViewPacketPage;
