"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { BookmarkPlus, Check, Eye, Share2 } from "lucide-react";
import { JournalButton, journalButtonClass } from "@/components/journal";
import { cn } from "@/lib/utils";
import { http, HttpError } from "@/lib/http";
import { loadWithOfflineCopy } from "@/lib/offlineTrips";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { CreatorLink } from "@/components/CreatorLink";
import type { CreatorRef } from "@/lib/creators";
import { TripDetailSkeleton } from "@/components/TripDetailSkeleton";
import { shareLink } from "@/lib/shareLink";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { guessTransportMode } from "@/lib/transportGuess";
import { RouteViewer } from "@/components/route-viewer/RouteViewer";
import { AccessBadge, ViewerHeader, headerButton } from "@/components/route-viewer/ViewerHeader";
import { SaveCopyDialog } from "@/components/route-viewer/SaveCopyDialog";
import { normalizeDays, routeText } from "@/components/route-viewer/normalize";
import type { TravelProfile } from "@/components/route-viewer/types";

interface SharedPacket {
  id: number;
  name: string;
  description?: string;
  shareType: string;
  shareViews: number;
  author?: CreatorRef | null;
  itineraryDays: unknown[];
  createdAt: string;
}

const SharedPacketPage = () => {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const params = useParams();
  const router = useRouter();
  const shareCode = params.shareCode as string;
  const isZh = useLanguageStore((s) => s.language) === "zh";

  const [packet, setPacket] = useState<SharedPacket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadErrorKind | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);

  const fetchSharedPacket = useCallback(async () => {
    if (!shareCode) return;
    try {
      setLoading(true);
      setError(null);
      const data = await loadWithOfflineCopy(
        `shared:${shareCode}`,
        async () => (await http.get(`/api/shared/${shareCode}`, { requiresAuth: false })) as any
      );
      if (data?.data?.packet) setPacket(data.data.packet);
      else setError("notFound");
    } catch (err) {
      // The creator switched this route to code-gated after sharing the link
      if (err instanceof HttpError && err.body?.code === "CODE_GATED" && err.body.packetId) {
        router.replace(`/travelPlans/${err.body.packetId}`);
        return;
      }
      console.error("Error fetching shared packet:", err);
      setError(getLoadErrorKind(err));
    } finally {
      setLoading(false);
    }
  }, [shareCode, router]);

  useEffect(() => {
    fetchSharedPacket();
  }, [fetchSharedPacket]);

  useDocumentTitle(packet?.name);

  const days = useMemo(() => normalizeDays(packet?.itineraryDays), [packet]);
  const totalStops = days.reduce((sum, d) => sum + d.stops.length, 0);

  const handleCopyShareLink = useCallback(async () => {
    const result = await shareLink({ title: packet?.name, url: window.location.href });
    if (result === "copied") {
      setCopiedLink(true);
      toast.success(isZh ? "链接已复制" : "Link copied");
      setTimeout(() => setCopiedLink(false), 2000);
    } else if (result === "failed") {
      toast.error(isZh ? "复制失败，请手动复制地址栏" : "Copy failed");
    }
  }, [isZh, packet?.name]);

  const handleConfirmSave = useCallback(async () => {
    if (!packet || !isAuthenticated) return;
    try {
      setSaving(true);
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently());
      }
      const response = (await http.post(`/api/packets/clone/${shareCode}`, {})) as any;
      if (response?.data?.id) setSavedId(response.data.id);
    } catch (err) {
      console.error("Error cloning shared plan:", err);
      toast.error(isZh ? "保存副本失败，请稍后重试" : "Could not save a copy. Please try again");
    } finally {
      setSaving(false);
    }
  }, [packet, isAuthenticated, shareCode, isZh, getAccessTokenSilently]);

  if (loading) {
    return <TripDetailSkeleton label={isZh ? "正在加载路线" : "Loading route"} />;
  }

  if (error || !packet) {
    return (
      <LoadError
        kind={error || "notFound"}
        notFoundTitle={isZh ? "这个分享链接打不开了" : "This share link does not open"}
        notFoundText={
          isZh
            ? `先核对链接：从聊天里复制时结尾常被截掉。你打开的链接结尾是「${shareCode}」，和对方发来的比一比。链接完整的话，可能是创作者把路线改成了仅自己可见或删除了，可以问问发链接给你的人。`
            : `Check the link first: copying from a chat often cuts off the end. The link you opened ends in "${shareCode}"; compare it with the one you were sent. If it is complete, the creator may have made the route private or deleted it. Ask whoever sent it to you.`
        }
        onRetry={fetchSharedPacket}
      >
        <Link href="/travelPlans" className={journalButtonClass("primary")}>
          {isZh ? "去看精选路线" : "Explore routes"}
        </Link>
      </LoadError>
    );
  }

  const header = (
    <ViewerHeader
      title={packet.name}
      backLabel={isZh ? "返回" : "Back"}
      onBack={() => {
        const cameFromHere = window.history.length > 1 && document.referrer.startsWith(window.location.origin);
        if (cameFromHere) router.back();
        else router.push("/travelPlans");
      }}
      // The reader's view: this route was shared with them, not by them
      badge={<AccessBadge tone="free">{isZh ? "分享给你" : "Shared with you"}</AccessBadge>}
      meta={
        <>
          <CreatorLink creator={packet.author} className="min-w-[4.5rem] max-w-[11rem] flex-shrink" />
          <span className="inline-flex items-center gap-1 flex-shrink-0" title={isZh ? "浏览次数" : "Views"}>
            <Eye className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only">{isZh ? "浏览次数" : "Views"}</span>
            <span className="font-round tabular-nums">{packet.shareViews}</span>
          </span>
        </>
      }
      actions={
        <>
          <button
            type="button"
            onClick={handleCopyShareLink}
            className={cn(headerButton, "w-11 md:w-auto !px-0 md:!px-3 gap-1.5")}
            aria-label={isZh ? "分享链接" : "Share link"}
          >
            {copiedLink ? <Check className="h-4 w-4 text-mint-deep" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
            <span className="hidden md:inline text-xs">{copiedLink ? (isZh ? "已复制" : "Copied") : isZh ? "分享" : "Share"}</span>
          </button>
          <JournalButton
            variant="primary"
            size="sm"
            onClick={() => setSaveOpen(true)}
            className="!min-h-0 h-11 sm:h-10 w-11 sm:w-auto !px-0 sm:!px-3 !rounded-card text-xs gap-1.5"
          >
            <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{isZh ? "保存副本" : "Save a copy"}</span>
          </JournalButton>
        </>
      }
    />
  );

  return (
    <>
      <RouteViewer
        routeId={packet.id}
        days={days}
        description={packet.description}
        initialProfile={guessTransportMode(routeText(packet.name, packet.description, days)) as TravelProfile}
        header={header}
        layerPrefix="shared-route"
      />
      <SaveCopyDialog
        open={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open);
          if (!open) setSavedId(null);
        }}
        routeName={packet.name}
        days={days.length}
        stops={totalStops}
        signedIn={isAuthenticated}
        saving={saving}
        savedId={savedId}
        onConfirm={handleConfirmSave}
        isZh={isZh}
      />
    </>
  );
};

export default SharedPacketPage;
