"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { Plus, MapPin, Calendar, Eye, Edit3, Trash2, Share2, Copy, Check, Sparkles, Search, X, Store, ListChecks } from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { QuickPinsManager } from "@/components/QuickPinsManager";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
  days?: number;
  places?: number;
  previewCoords?: Array<[number, number]>;
}

function getStaticMapCoverUrl(coords?: Array<[number, number]>): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token || !Array.isArray(coords) || coords.length === 0) return null;
  const valid = coords.slice(0, 8);
  const pins = valid
    .map(([lng, lat], idx) => `pin-s-${idx + 1}+7C3AED(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  const viewport =
    valid.length === 1
      ? `${valid[0][0].toFixed(5)},${valid[0][1].toFixed(5)},12,0`
      : "auto";
  const padding = valid.length > 1 ? "&padding=36" : "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/${viewport}/600x260@2x?access_token=${token}${padding}`;
}

const PacketsPage = () => {
  const { isAuthenticated, isLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [packets, setPackets] = useState<Packet[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingPacket, setDeletingPacket] = useState<Packet | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Share states
  const [sharingPacket, setSharingPacket] = useState<Packet | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [showShareConfirmDialog, setShowShareConfirmDialog] = useState(false);
  const [showShareLinkDialog, setShowShareLinkDialog] = useState(false);
  const [shareUrl, setShareUrl] = useState<string>("");
  const [shareLoading, setShareLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedShareType, setSelectedShareType] = useState<'free' | 'paid'>('free');

  // Marketplace Publish / Pricing states
  const [publishingPacket, setPublishingPacket] = useState<Packet | null>(null);
  const [publishIsPublic, setPublishIsPublic] = useState(true);
  const [publishMode, setPublishMode] = useState<'free' | 'paid'>('free');
  const [publishPrice, setPublishPrice] = useState('9.9');
  const [publishDesc, setPublishDesc] = useState('');
  const [publishCover, setPublishCover] = useState('');
  const [publishLoading, setPublishLoading] = useState(false);
  const [showQuickPinsModal, setShowQuickPinsModal] = useState(false);

  const openPublishDialog = (packet: Packet) => {
    setPublishingPacket(packet);
    setPublishIsPublic(packet.isPublic ?? true);
    const numCost = parseFloat(packet.cost || '0') || 0;
    setPublishMode(numCost > 0 ? 'paid' : 'free');
    setPublishPrice(numCost > 0 ? String(numCost) : '9.9');
    setPublishDesc(packet.description || '');
    setPublishCover(packet.coverImgUrl || '');
  };

  const handleSavePublish = async () => {
    if (!publishingPacket) return;
    setPublishLoading(true);
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently({ cacheMode: 'on' });
        useAuthStore.getState().setToken(token);
      }
      const finalCost = publishMode === 'paid' ? Math.max(0.01, parseFloat(publishPrice) || 9.9).toFixed(2) : '0.00';
      await http.patch(`/api/packets/${publishingPacket.id}/publish`, {
        isPublic: publishIsPublic,
        cost: finalCost,
        currencyCode: 'CNY',
        description: publishDesc,
        coverImgUrl: publishCover.trim() || '',
      });
      setPackets((prev) =>
        prev.map((p) =>
          p.id === publishingPacket.id
            ? {
                ...p,
                isPublic: publishIsPublic,
                cost: finalCost,
                description: publishDesc,
                coverImgUrl: publishCover.trim() || undefined,
              }
            : p
        )
      );
      setPublishingPacket(null);
      toast.success(
        publishIsPublic
          ? language === 'zh'
            ? '已成功上架到「攻略市场」！'
            : 'Published to Marketplace!'
          : language === 'zh'
          ? '已从攻略市场下架'
          : 'Unpublished from Marketplace'
      );
    } catch (err) {
      console.error('Failed to publish packet:', err);
      toast.error(language === 'zh' ? '上架设置保存失败，请重试' : 'Failed to update listing');
    } finally {
      setPublishLoading(false);
    }
  };

  const fetchPackets = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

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
          throw new Error("Authentication failed. Please log in again.");
        }
      }

      const response = await http.get("/api/packets") as any;
      
      if (response && response.data) {
        const data = response.data.map((item: any) => {
          return {
            ...item,
            title: item.name,
          }
        });
        setPackets(data);
      } else {
        setPackets([]);
      }
    } catch (error) {
      console.error("Error fetching packets:", error);
      setError(t.failedToFetch);
      setPackets([]);
    } finally {
      setLoading(false);
    }
  }, [getAccessTokenSilently, t]);

  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      // Add a delay to ensure token is set by TokenGuard
      // This fixes the race condition on first login
      // Increased delay to give more time for token initialization
      const timer = setTimeout(() => {
        fetchPackets();
      }, 300);
      
      return () => clearTimeout(timer);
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
        setDeleteError(error instanceof Error ? error.message : t.error);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  // Share functionality
  const handleShare = useCallback((packet: Packet) => {
    setSharingPacket(packet);
    
    // If already sharing, show the link dialog directly
    if (packet.shareCode) {
      const baseUrl = window.location.origin;
      setShareUrl(`${baseUrl}/shared/${packet.shareCode}`);
      setShowShareLinkDialog(true);
      return;
    }

    // Show confirmation dialog for new sharing
    setShowShareConfirmDialog(true);
  }, []);

  const handleConfirmShare = useCallback(async () => {
    if (!sharingPacket) return;

    try {
      setShareLoading(true);
      setShareError(null);

      let token = useAuthStore.getState().token;
      if (!token) {
        try {
          token = await getAccessTokenSilently({ cacheMode: 'on' });
          useAuthStore.getState().setToken(token);
        } catch (tokenError) {
          console.error("Failed to get access token:", tokenError);
          setShareError(t.authenticationFailed);
          return;
        }
      }

      const response = await http.post(`/api/packets/${sharingPacket.id}/share`, {
        shareType: selectedShareType
      }) as any;

      if (response && response.data) {
        const shareCode = response.data.shareCode;
        const shareUrl = `${window.location.origin}/shared/${shareCode}`;
        setShareUrl(shareUrl);
        setPackets(prev => prev.map(p =>
          p.id === sharingPacket.id
            ? { ...p, shareCode, shareType: selectedShareType, shareViews: 0 }
            : p
        ));
        setSharingPacket(prev => prev ? {
          ...prev,
          shareCode,
          shareType: selectedShareType,
          shareViews: 0
        } : null);
        setShowShareConfirmDialog(false);
        setShowShareLinkDialog(true);
      }
    } catch (error) {
      console.error('Error enabling sharing:', error);
      setShareError(t.error);
    } finally {
      setShareLoading(false);
    }
  }, [sharingPacket, selectedShareType, getAccessTokenSilently, t]);

  const handleCopyLink = useCallback(async () => {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      toast.success(language === "zh" ? "分享链接已复制！" : "Share link copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy link:', error);
      toast.error(language === "zh" ? "复制失败，请手动选中链接复制" : "Copy failed, please copy manually");
    }
  }, [shareUrl, language]);

  const handleDisableShare = useCallback(async () => {
    if (!sharingPacket?.shareCode) return;

    try {
      setShareLoading(true);
      setShareError(null);

      let token = useAuthStore.getState().token;
      if (!token) {
        try {
          token = await getAccessTokenSilently({ cacheMode: 'on' });
          useAuthStore.getState().setToken(token);
        } catch (tokenError) {
          console.error("Failed to get access token:", tokenError);
          setShareError(t.authenticationFailed);
          return;
        }
      }

      await http.delete(`/api/packets/${sharingPacket.id}/share`);
      setPackets(prev => prev.map(p =>
        p.id === sharingPacket.id
          ? { ...p, shareCode: undefined, shareType: 'private' }
          : p
      ));
      setShowShareLinkDialog(false);
      setShareUrl('');
      setSharingPacket(null);
    } catch (error) {
      console.error('Error disabling sharing:', error);
      setShareError(t.error);
    } finally {
      setShareLoading(false);
    }
  }, [sharingPacket, getAccessTokenSilently, t]);

  if (isLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center">
          <div className="text-2xl font-semibold text-gray-700 mb-4">
            {t.verifyingLogin}
          </div>
          <div className="relative inline-flex">
            <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
            <div className="relative animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-600"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center p-8 bg-white/90 backdrop-blur-sm rounded-2xl shadow-2xl max-w-md mx-4 border border-purple-100">
          <div className="text-6xl mb-6">🔒</div>
          <h1 className="text-3xl font-bold text-gray-800 mb-4">{t.loginRequired}</h1>
          <p className="text-gray-600 mb-6">{t.loginRequiredMessage}</p>
          <Link href="/login">
            <Button className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-8 py-3 rounded-lg font-semibold transition-all duration-300 border-0 shadow-lg">
              {t.goToLogin}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">{t.myTravelPlans}</h1>
              <p className="text-gray-600 mt-2">{t.managePlansSubtitle}</p>
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {packets.length > 0 && (
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={language === "zh" ? "搜索行程名称或简介…" : "Search plans…"}
                    className="pl-9 pr-8 bg-white/90 border-purple-200 rounded-xl"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowQuickPinsModal(true)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border-purple-200 text-purple-700 bg-white hover:bg-purple-50 px-4 py-2.5 font-semibold shrink-0"
              >
                <ListChecks className="h-4 w-4" />
                <span>{language === "zh" ? "快捷标记" : "Quick Pins"}</span>
              </Button>
              <Link href="/createTravelPlan">
                <Button className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-5 py-2.5 rounded-xl font-semibold transition-all duration-300 flex items-center gap-2 border-0 shadow-lg hover:shadow-xl shrink-0">
                  <Plus className="h-5 w-5" />
                  {t.createNewPlan}
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="relative inline-flex mb-4">
                <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
                <div className="relative animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-600"></div>
              </div>
              <p className="text-gray-600">{t.loadingPlans}</p>
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center">
              <svg className="h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <div className="text-center">
              <p className="font-semibold text-gray-800">{t.failedToFetch}</p>
              {error !== t.failedToFetch && (
                <p className="text-sm text-red-500 mt-1">{error}</p>
              )}
            </div>
            <Button
              onClick={fetchPackets}
              className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 transition-all duration-300 active:scale-95"
            >
              {t.reload}
            </Button>
          </div>
        ) : packets.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-6xl mb-6">✈️</div>
            <h2 className="text-2xl font-semibold text-gray-800 mb-4">{t.noPlansYet}</h2>
            <p className="text-gray-600 mb-8 max-w-md mx-auto">
              {t.noPlansMessage}
            </p>
            <Link href="/createTravelPlan">
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-8 py-3 rounded-lg font-semibold transition-all duration-300 border-0 shadow-lg">
                {t.createFirstPlan}
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
            {packets
              .filter((p) => {
                if (!searchQuery.trim()) return true;
                const q = searchQuery.trim().toLowerCase();
                return (
                  (p.title || "").toLowerCase().includes(q) ||
                  (p.description || "").toLowerCase().includes(q) ||
                  (p.destination || "").toLowerCase().includes(q)
                );
              })
              .map((packet) => {
                const mapCoverUrl = getStaticMapCoverUrl(packet.previewCoords);
                return (
              <Card
                key={packet.id}
                className="group relative overflow-hidden bg-white hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 border border-purple-100/80 hover:border-purple-300 rounded-2xl flex flex-col"
              >
                {/* Mapbox Static Map Cover Thumbnail */}
                <Link href={`/packets/${packet.id}/view`} className="block relative h-36 w-full overflow-hidden bg-gradient-to-br from-purple-100 via-pink-50 to-sky-100">
                  {mapCoverUrl && !failedCovers[packet.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mapCoverUrl}
                      alt={packet.title || t.untitledPlan}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                      onError={() =>
                        setFailedCovers((prev) => ({ ...prev, [packet.id]: true }))
                      }
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-lg">
                        <MapPin className="h-6 w-6 text-white" />
                      </div>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                  {/* Status badges */}
                  <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                    {packet.isPublic && (
                      <div className="px-2.5 py-1 bg-emerald-500/95 text-white text-[11px] font-bold rounded-full shadow flex items-center gap-1">
                        <Store className="h-3 w-3" />
                        {parseFloat(packet.cost || "0") > 0
                          ? `¥${parseFloat(packet.cost || "0")}`
                          : language === "zh"
                          ? "已上架"
                          : "Listed"}
                      </div>
                    )}
                    {packet.shareCode && (
                      <div className="px-2.5 py-1 bg-gradient-to-r from-purple-500 to-pink-500 text-white text-[11px] font-bold rounded-full shadow flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        {t.publicBadge}
                      </div>
                    )}
                  </div>
                  {/* Compact stats overlay on cover */}
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-xs font-semibold">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm">
                        {getDaysCount(packet)} {t.days}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm">
                        {getMarkersCount(packet)} {t.places}
                      </span>
                    </div>
                  </div>
                </Link>

                <CardHeader className="pb-2 pt-3.5 relative z-10">
                  <CardTitle className="text-base font-bold text-gray-900 overflow-hidden">
                    <Link
                      href={`/packets/${packet.id}/view`}
                      className="line-clamp-1 group-hover:text-purple-600 transition-colors duration-200"
                    >
                      {packet.title || t.untitledPlan}
                    </Link>
                  </CardTitle>
                  {packet.description && (
                    <p className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed">
                      {packet.description}
                    </p>
                  )}
                </CardHeader>

                <CardContent className="pt-1 pb-3.5 relative z-10 flex-1 flex flex-col justify-end space-y-3">
                  {packet.createdAt && (
                    <div className="text-[11px] text-gray-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {t.createdOn} {formatDate(packet.createdAt)}
                    </div>
                  )}

                  {/* Streamlined Action Bar: Primary View & Navigate + Compact Edit/Store/Share/Delete */}
                  <div className="flex items-center gap-1.5 pt-2.5 border-t border-gray-100">
                    <Link href={`/packets/${packet.id}/view`} className="flex-1">
                      <Button
                        size="sm"
                        className="w-full h-9 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 shadow-sm font-medium text-xs transition-all active:scale-95"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1.5" />
                        {language === "zh" ? "查看路线" : t.view}
                      </Button>
                    </Link>
                    <Link href={`/createTravelPlan?packetId=${packet.id}`}>
                      <Button
                        variant="outline"
                        size="icon"
                        className="w-9 h-9 rounded-xl border-gray-200 text-gray-600 hover:bg-purple-50 hover:text-purple-600 hover:border-purple-200 transition-colors"
                        title={t.edit}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => openPublishDialog(packet)}
                      className={cn(
                        "w-9 h-9 rounded-xl transition-colors",
                        packet.isPublic
                          ? "border-emerald-300 bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                          : "border-gray-200 text-gray-600 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200"
                      )}
                      title={
                        language === "zh"
                          ? packet.isPublic
                            ? "管理市场上架与定价"
                            : "上架到攻略市场/售卖"
                          : "Publish / Price in Marketplace"
                      }
                    >
                      <Store className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => handleShare(packet)}
                      className={cn(
                        "w-9 h-9 rounded-xl transition-colors",
                        packet.shareCode
                          ? "border-purple-300 bg-purple-50 text-purple-600 hover:bg-purple-100"
                          : "border-gray-200 text-gray-600 hover:bg-purple-50 hover:text-purple-600 hover:border-purple-200"
                      )}
                      title={packet.shareCode ? t.shared : t.shareAction}
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setDeletingPacket(packet)}
                      className="w-9 h-9 rounded-xl border-gray-200 text-gray-400 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors"
                      title={t.delete}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
                );
              })}
          </div>
        )}
      </div>

      {/* Creator Publish & Pricing Dialog */}
      <Dialog open={!!publishingPacket} onOpenChange={(open) => !open && setPublishingPacket(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Store className="h-5 w-5 text-emerald-600" />
              {language === "zh" ? "上架到攻略市场 & 定价售卖" : "Publish to Marketplace"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Public Switch */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200">
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  {language === "zh" ? "公开上架到攻略市场" : "List publicly in Marketplace"}
                </p>
                <p className="text-xs text-gray-500">
                  {language === "zh"
                    ? "开启后所有用户都能在「攻略市场」浏览与搜索到该攻略"
                    : "Allow travelers to discover this guide in the Marketplace"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishIsPublic((v) => !v)}
                className={cn(
                  "w-11 h-6 rounded-full transition-colors relative flex-shrink-0",
                  publishIsPublic ? "bg-emerald-500" : "bg-gray-300"
                )}
              >
                <span
                  className={cn(
                    "block w-5 h-5 rounded-full bg-white shadow transform transition-transform absolute top-0.5",
                    publishIsPublic ? "translate-x-5" : "translate-x-0.5"
                  )}
                />
              </button>
            </div>

            {publishIsPublic && (
              <>
                {/* Free vs Paid */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-gray-700">
                    {language === "zh" ? "售卖模式" : "Pricing Model"}
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPublishMode("free")}
                      className={cn(
                        "p-3 rounded-xl border text-left transition",
                        publishMode === "free"
                          ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-300"
                          : "border-gray-200 hover:border-gray-300"
                      )}
                    >
                      <p className="text-sm font-bold text-gray-900">
                        {language === "zh" ? "免费共享" : "Free"}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {language === "zh" ? "全部站点免费开放与克隆" : "Open for everyone"}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPublishMode("paid")}
                      className={cn(
                        "p-3 rounded-xl border text-left transition",
                        publishMode === "paid"
                          ? "border-purple-500 bg-purple-50 ring-1 ring-purple-300"
                          : "border-gray-200 hover:border-gray-300"
                      )}
                    >
                      <p className="text-sm font-bold text-gray-900">
                        {language === "zh" ? "付费精品攻略" : "Paid Guide"}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {language === "zh" ? "全图模糊锁定，支付或兑换码解锁" : "Full map locked until paid or redeemed"}
                      </p>
                    </button>
                  </div>
                </div>

                {publishMode === "paid" && (
                  <div className="space-y-2">
                    <Label htmlFor="publish-price" className="text-xs font-semibold text-gray-700">
                      {language === "zh" ? "定价（人民币 ¥）" : "Price (CNY ¥)"}
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="publish-price"
                        type="number"
                        min="0.01"
                        step="0.1"
                        value={publishPrice}
                        onChange={(e) => setPublishPrice(e.target.value)}
                        className="w-32"
                      />
                      {["9.9", "19.9", "29.9"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPublishPrice(preset)}
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition",
                            publishPrice === preset
                              ? "border-purple-500 bg-purple-50 text-purple-700"
                              : "border-gray-200 text-gray-600 hover:bg-gray-50"
                          )}
                        >
                          ¥{preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="publish-desc" className="text-xs font-semibold text-gray-700">
                    {language === "zh" ? "市场推荐语（吸引买家点击）" : "Marketplace Description"}
                  </Label>
                  <Textarea
                    id="publish-desc"
                    rows={3}
                    value={publishDesc}
                    onChange={(e) => setPublishDesc(e.target.value)}
                    placeholder={
                      language === "zh"
                        ? "介绍这份攻略的核心亮点、适合人群、包含的独家避坑与机位信息…"
                        : "Highlight what makes this guide valuable…"
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="publish-cover" className="text-xs font-semibold text-gray-700">
                    {language === "zh" ? "自定义封面图 URL（留空则自动用地图路线封面）" : "Custom Cover URL (optional)"}
                  </Label>
                  <Input
                    id="publish-cover"
                    value={publishCover}
                    onChange={(e) => setPublishCover(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishingPacket(null)}>
              {t.cancel}
            </Button>
            <Button
              disabled={publishLoading}
              onClick={handleSavePublish}
              className="bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white border-0"
            >
              {publishLoading
                ? language === "zh"
                  ? "保存中…"
                  : "Saving…"
                : publishIsPublic
                ? language === "zh"
                  ? "确认上架"
                  : "Publish Now"
                : language === "zh"
                ? "确认下架"
                : "Unpublish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingPacket} onOpenChange={() => { setDeletingPacket(null); setDeleteError(null); }}>
        <DialogContent className="sm:max-w-[425px] mx-4">
          <DialogHeader>
            <DialogTitle>{t.confirmDeleteTitle}</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-gray-600 mb-2">
              {t.confirmDeleteMessage} <span className="font-medium">{deletingPacket?.title || t.untitledPlan}</span>?
            </p>
            <p className="text-sm text-red-600 font-medium">
              {t.confirmDeleteWarning}
            </p>
            {deleteError && (
              <p className="text-sm text-red-600 mt-3 bg-red-50 rounded-lg px-3 py-2">{deleteError}</p>
            )}
          </div>
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <Button
              variant="outline"
              onClick={() => { setDeletingPacket(null); setDeleteError(null); }}
              disabled={deleteLoading}
              className="flex-1 min-h-[44px] rounded-xl active:scale-95 transition-all duration-200"
            >
              {t.cancel}
            </Button>
            <Button
              onClick={() => deletingPacket && handleDeletePacket(deletingPacket)}
              disabled={deleteLoading}
              className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white active:scale-95 transition-all duration-200"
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

      {/* Share Confirmation Dialog */}
      <Dialog open={showShareConfirmDialog} onOpenChange={(open) => { setShowShareConfirmDialog(open); if (!open) setShareError(null); }}>
        <DialogContent className="sm:max-w-md bg-gradient-to-br from-purple-50 to-pink-50">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl">
              <div className="p-2 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg">
                <Share2 className="h-6 w-6 text-white" />
              </div>
              {t.sharePlanTitle}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-gray-700">{t.shareDialogIntro}</p>

            <div className="space-y-3">
              <div
                className={cn(
                  "flex items-start space-x-3 p-4 rounded-xl border-2 cursor-pointer transition-all duration-200",
                  selectedShareType === 'free'
                    ? "border-purple-500 bg-white shadow-lg scale-105"
                    : "border-gray-200 bg-white/50 hover:border-purple-300"
                )}
                onClick={() => setSelectedShareType('free')}
              >
                <input
                  type="radio"
                  id="free-share"
                  name="shareType"
                  value="free"
                  checked={selectedShareType === 'free'}
                  onChange={(e) => setSelectedShareType(e.target.value as 'free')}
                  className="mt-1 w-4 h-4 text-purple-600"
                />
                <label htmlFor="free-share" className="flex-1 cursor-pointer">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-900">{t.freeSharing}</span>
                    <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded-full font-medium">
                      {t.recommended}
                    </span>
                  </div>
                  <div className="text-sm text-gray-600 mt-1">{t.freeSharingDesc}</div>
                  <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
                    <Sparkles className="h-3 w-3" />
                    <span>{t.perfectForSharing}</span>
                  </div>
                </label>
              </div>

              <div className="flex items-start space-x-3 p-4 rounded-xl border-2 border-gray-200 bg-gray-50/50 opacity-60">
                <input type="radio" id="paid-share" name="shareType" value="paid" disabled className="mt-1 w-4 h-4" />
                <label htmlFor="paid-share" className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-500">{t.premiumSharing}</span>
                    <span className="px-2 py-0.5 bg-yellow-100 text-yellow-700 text-xs rounded-full font-medium">
                      {t.comingSoon}
                    </span>
                  </div>
                  <div className="text-sm text-gray-500 mt-1">{t.premiumSharingDesc}</div>
                </label>
              </div>
            </div>

            {shareError && (
              <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{shareError}</p>
            )}
          </div>
          <DialogFooter className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => { setShowShareConfirmDialog(false); setShareError(null); }}
              disabled={shareLoading}
              className="hover:bg-gray-100"
            >
              {t.cancel}
            </Button>
            <Button
              onClick={handleConfirmShare}
              disabled={shareLoading}
              className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 shadow-lg"
            >
              {shareLoading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  {t.creating}
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 mr-2" />
                  {t.createShareLink}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share Link Dialog */}
      <Dialog open={showShareLinkDialog} onOpenChange={(open) => { setShowShareLinkDialog(open); if (!open) setShareError(null); }}>
        <DialogContent className="sm:max-w-lg bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl">
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg blur-md opacity-50"></div>
                <div className="relative p-2 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg">
                  <Check className="h-6 w-6 text-white" />
                </div>
              </div>
              {t.shareLinkCreated} 🎉
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-white rounded-xl p-4 shadow-md border border-purple-100">
              <Label htmlFor="share-link" className="text-sm font-semibold text-gray-700 mb-2 block">
                {t.yourShareLink}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="share-link"
                  value={shareUrl}
                  readOnly
                  className="flex-1 bg-gray-50 border-gray-200 font-mono text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCopyLink}
                  className={cn(
                    "transition-all duration-300",
                    copied
                      ? "bg-green-500 hover:bg-green-600"
                      : "bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600"
                  )}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 mr-1" />
                      {t.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 mr-1" />
                      {t.copy}
                    </>
                  )}
                </Button>
              </div>
              <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                <Eye className="h-3 w-3" />
                {t.anyoneCanView}
              </p>
            </div>

            {sharingPacket?.shareViews !== undefined && sharingPacket.shareViews > 0 && (
              <div className="bg-gradient-to-r from-purple-100 to-pink-100 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Eye className="h-5 w-5 text-purple-600" />
                    <span className="text-sm font-medium text-gray-700">{t.totalViews}</span>
                  </div>
                  <span className="text-2xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
                    {sharingPacket.shareViews}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="bg-white rounded-lg p-3 text-center border border-purple-100">
                <Share2 className="h-5 w-5 text-purple-500 mx-auto mb-1" />
                <div className="text-xs text-gray-600">{t.shareable}</div>
              </div>
              <div className="bg-white rounded-lg p-3 text-center border border-pink-100">
                <Eye className="h-5 w-5 text-pink-500 mx-auto mb-1" />
                <div className="text-xs text-gray-600">{t.viewOnly}</div>
              </div>
              <div className="bg-white rounded-lg p-3 text-center border border-blue-100">
                <Sparkles className="h-5 w-5 text-blue-500 mx-auto mb-1" />
                <div className="text-xs text-gray-600">{t.freeLabel}</div>
              </div>
            </div>

            {shareError && (
              <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{shareError}</p>
            )}
          </div>
          <DialogFooter className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleDisableShare}
              disabled={shareLoading}
              className="hover:bg-red-50 hover:text-red-600 hover:border-red-300"
            >
              {shareLoading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-600 mr-2"></div>
                  {t.stopping}
                </>
              ) : (
                t.stopSharing
              )}
            </Button>
            <Button
              onClick={() => { setShowShareLinkDialog(false); setSharingPacket(null); setShareError(null); }}
              className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0"
            >
              {t.done}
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