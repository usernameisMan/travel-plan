"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { Eye, KeyRound, Lock, Pencil, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { http } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { CreatorLink } from "@/components/CreatorLink";
import type { CreatorRef } from "@/lib/creators";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import { ShareManagerDialog } from "@/components/ShareManagerDialog";
import { getAccessLabel, getShareMode } from "@/lib/access";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { guessTransportMode } from "@/lib/transportGuess";
import { cn } from "@/lib/utils";
import { RouteViewer } from "@/components/route-viewer/RouteViewer";
import { AccessBadge, ViewerHeader } from "@/components/route-viewer/ViewerHeader";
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
}

const ViewPacketPage = () => {
  const { isAuthenticated, isLoading: authLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const params = useParams();
  const router = useRouter();
  const packetId = params.id as string;
  const { language } = useLanguageStore();
  const isZh = language === "zh";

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
      <div className="w-full h-full flex items-center justify-center p-6">
        <div className="w-full max-w-md text-center p-8 bg-white rounded-2xl border border-brand-100">
          <Lock className="w-10 h-10 text-brand-600 mx-auto mb-5" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{isZh ? "登录后查看这条路线" : "Sign in to see this route"}</h1>
          <p className="text-gray-600 mb-6">{isZh ? "这是你账号里的路线，登录后才能打开。" : "This route is in your account. Sign in to open it."}</p>
          <Button
            onClick={() =>
              loginWithRedirect({
                appState: { returnTo: `/packets/${packetId}/view` },
                authorizationParams: { ui_locales: getAuth0UiLocale(language) },
              })
            }
            className="bg-brand-600 hover:bg-brand-700 text-white px-8 h-11 rounded-xl font-semibold"
          >
            {isZh ? "去登录" : "Sign in"}
          </Button>
        </div>
      </div>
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
        <Button asChild className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
          <Link href={`/travelPlans/${packetId}`}>{isZh ? "在精选路线中打开" : "Open in Routes"}</Link>
        </Button>
        <Button variant="outline" className="h-11 rounded-xl" onClick={() => router.push("/packets")}>
          {isZh ? "回到我的路线" : "Back to my routes"}
        </Button>
      </LoadError>
    );
  }

  const mode = getShareMode(packet);
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);

  const header = (
    <ViewerHeader
      title={packet.name}
      backLabel={isZh ? "返回我的路线" : "Back to my routes"}
      backHref="/packets"
      badge={
        <AccessBadge tone={mode === "code_gated" ? "gated" : mode === "private" ? "neutral" : "free"}>
          {mode === "private" ? (isZh ? "还没分享" : "Not shared") : getAccessLabel(mode, isZh)}
        </AccessBadge>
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
          <Button asChild variant="outline" size="sm" className="tap-area h-9 px-2.5 rounded-xl text-gray-700">
            <Link href={`/createTravelPlan?packetId=${packet.id}`}>
              <Pencil className="h-4 w-4 mr-1" aria-hidden="true" />
              <span className="text-xs">{isZh ? "编辑" : "Edit"}</span>
            </Link>
          </Button>
          <Button
              variant="outline"
              size="sm"
              onClick={() => setShareOpen(true)}
              className={cn(
                "tap-area h-9 px-2.5 rounded-xl font-medium",
                mode !== "private" && "border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
              )}
            >
              <Share2 className="h-4 w-4 mr-1" aria-hidden="true" />
              <span className="text-xs">{isZh ? "分享" : "Share"}</span>
            </Button>
        </>
      }
    />
  );

  // What readers get, said where the owner looks at the route
  const intro = (
    <div className="mx-3 mt-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-gray-700 space-y-1.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-gray-900">
          {mode === "private" ? (isZh ? "只有你能看到" : "Only you can see it") : getAccessLabel(mode, isZh)}
        </span>
        {mode !== "private" && (
          <span className="inline-flex items-center gap-1 text-gray-600">
            <Eye className="w-3 h-3" aria-hidden="true" />
            {isZh ? `${packet.shareViews || 0} 次浏览` : `${packet.shareViews || 0} views`}
          </span>
        )}
      </p>
      <p className="text-gray-600 leading-relaxed">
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
        <button type="button" onClick={() => setShareOpen(true)} className="tap-area font-semibold text-brand-700 hover:underline underline-offset-2">
          {mode === "private" ? (isZh ? "分享这条路线" : "Share this route") : isZh ? "管理分享" : "Manage sharing"}
        </button>
        {mode === "code_gated" && (
          <Link href="/creator" className="tap-area inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline underline-offset-2">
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
        open={shareOpen}
        onOpenChange={setShareOpen}
        onSaved={(update) => setPacket((prev) => (prev ? { ...prev, ...update } : prev))}
      />
    </>
  );
};

export default ViewPacketPage;
