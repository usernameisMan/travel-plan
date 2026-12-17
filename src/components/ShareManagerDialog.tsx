"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CircleCheck,
  Coins,
  Copy,
  Eye,
  Globe,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Share2,
  X,
} from "lucide-react";
import { http, HttpError, isNetworkError } from "@/lib/http";
import {
  getAccessMode,
  getPassLabel,
  getShareMode,
  getSharePath,
  type AccessMode,
  type PassType,
  type ShareMode,
} from "@/lib/access";
import { getCreatorName, type CreatorRef } from "@/lib/creators";
import type { CreditStore } from "@/lib/credits";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { isPhotoUploadEnabled, uploadPhoto } from "@/lib/photoUpload";
import { canUseShareSheet, copyText, shareLink } from "@/lib/shareLink";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ShareManagerPacket {
  id: string | number;
  title?: string;
  name?: string;
  isPublic?: boolean;
  shareType?: string;
  shareCode?: string | null;
  shareViews?: number;
  cost?: string | null;
  description?: string;
  coverImgUrl?: string | null;
  creatorContact?: string;
  /** Set when the plan is a saved copy of someone else's route: it is renamed before it goes out */
  copiedFrom?: { name: string; creator: CreatorRef | null } | null;
}

export interface ShareManagerUpdate {
  isPublic: boolean;
  shareType: AccessMode;
  shareCode?: string;
  cost: string;
  description: string;
  coverImgUrl?: string;
  creatorContact: string;
  /** New title, only when it was changed here */
  name?: string;
}

interface ShareManagerDialogProps {
  packet: ShareManagerPacket | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Must update `packet`: the link shown after saving comes from it */
  onSaved: (update: ShareManagerUpdate) => void;
}

interface CreatorCard {
  displayName: string;
  contactInfo: string;
}

const PASS_TYPES: PassType[] = ["1day", "permanent", "creator_month"];
const PROFILE_HREF = "/creator#profile-heading";
const MAX_COVER_CHOICES = 8;
// Older copies were saved with an English suffix
const COPY_SUFFIX = /\s*\(Copy\)\s*$/i;

const getTitle = (packet: ShareManagerPacket | null) => packet?.title || packet?.name || "";
const isCopy = (packet: ShareManagerPacket | null) =>
  Boolean(packet?.copiedFrom) || COPY_SUFFIX.test(getTitle(packet));

/** One place for who can open a plan and for the link to send them. */
export function ShareManagerDialog({ packet, open, onOpenChange, onSaved }: ShareManagerDialogProps) {
  const { getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [mode, setMode] = useState<ShareMode>("private");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [cover, setCover] = useState("");
  const [showCoverUrl, setShowCoverUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  // Read-only here: the name and default contact belong to the account and are edited on the creator card
  const [card, setCard] = useState<CreatorCard | null>(null);
  const [codeCosts, setCodeCosts] = useState<Record<PassType, number> | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [stopPhotos, setStopPhotos] = useState<string[] | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Load the saved settings each time the dialog opens, not while the user is editing
  useEffect(() => {
    if (!open || !packet) return;
    setMode(getShareMode(packet));
    setTitle(getTitle(packet).replace(COPY_SUFFIX, ""));
    setDescription(packet.description || "");
    setContact(packet.creatorContact || "");
    setCover(packet.coverImgUrl || "");
    setShowCoverUrl(false);
    setStopPhotos(null);
    setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packet?.id]);

  const ensureToken = async () => {
    if (!useAuthStore.getState().token) {
      useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
    }
  };

  // Account-level facts shown next to the choices: the creator card, code prices and the credit balance
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        await ensureToken();
      } catch (err) {
        console.error("Failed to get a token for sharing settings:", err);
        return;
      }
      const [profile, store, account] = await Promise.allSettled([
        http.get<{ data?: Partial<CreatorCard> }>("/api/creator/profile"),
        http.get<{ data?: CreditStore }>("/api/credits/packs", { requiresAuth: false }),
        http.get<{ data?: { balance?: number } }>("/api/credits/me"),
      ]);
      if (cancelled) return;
      if (profile.status === "fulfilled") {
        setCard({
          displayName: profile.value?.data?.displayName || "",
          contactInfo: profile.value?.data?.contactInfo || "",
        });
      }
      // Prices and balance are left out rather than guessed when they fail to load
      if (store.status === "fulfilled" && store.value?.data?.codeCosts) setCodeCosts(store.value.data.codeCosts);
      if (account.status === "fulfilled" && typeof account.value?.data?.balance === "number") {
        setBalance(account.value.data.balance);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const savedMode = getShareMode(packet);
  const sharePath = getSharePath(packet);
  const shareUrl = sharePath && typeof window !== "undefined" ? `${window.location.origin}${sharePath}` : "";
  const isListed = mode === "free" || mode === "code_gated";
  const hasLiveFreeLink = Boolean(packet?.shareCode) && packet?.shareType === "free";
  const endsFreeLink = hasLiveFreeLink && (mode === "private" || mode === "code_gated");
  // Taking a code-gated route off the list ends subscriptions to it; passes already redeemed stay (backend resolveRouteAccess)
  const unlistsGatedRoute = savedMode === "code_gated" && (mode === "private" || mode === "link");
  const askRename = isCopy(packet) && mode !== "private";
  const cheapestCode = codeCosts ? Math.min(...PASS_TYPES.map((type) => codeCosts[type])) : null;
  const shortOfCredits = balance !== null && cheapestCode !== null && balance < cheapestCode;

  // Photos already on the route's stops, offered as covers once the cover field is shown
  useEffect(() => {
    if (!open || !packet || !isListed || stopPhotos !== null) return;
    let cancelled = false;
    isPhotoUploadEnabled().then((enabled) => !cancelled && setCanUpload(enabled));
    (async () => {
      try {
        await ensureToken();
        const res = await http.get<{ data?: { itineraryDays?: Array<{ markers?: Array<{ description?: string }> }> } }>(
          `/api/packets/${packet.id}`
        );
        const urls = (res?.data?.itineraryDays || [])
          .flatMap((day) => day.markers || [])
          .flatMap((marker) => parseMarkerDescription(marker.description).images || []);
        if (!cancelled) setStopPhotos(Array.from(new Set(urls)).slice(0, MAX_COVER_CHOICES));
      } catch (err) {
        // The address field still works without these
        console.warn("Could not load stop photos for the cover:", err);
        if (!cancelled) setStopPhotos([]);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packet?.id, isListed, stopPhotos]);

  const options: Array<{ mode: ShareMode; icon: typeof Lock; title: string; desc: string }> = [
    {
      mode: "private",
      icon: Lock,
      title: isZh ? "仅自己可见" : "Only me",
      desc: isZh ? "不出现在精选路线，也没有分享链接" : "Not listed in Routes and no share link",
    },
    {
      mode: "link",
      icon: Link2,
      title: isZh ? "链接分享" : "Anyone with the link",
      desc: isZh ? "拿到链接的人可免费看完整内容，不出现在精选路线" : "Full content for free, not listed in Routes",
    },
    {
      mode: "free",
      icon: Globe,
      title: isZh ? "免费公开" : "Public and free",
      desc: isZh ? "展示在精选路线，所有人可看完整内容" : "Listed in Routes, full content open to everyone",
    },
    {
      mode: "code_gated",
      icon: KeyRound,
      title: isZh ? "凭码解锁" : "Code-gated",
      desc: isZh
        ? "展示在精选路线，只能看到简介和评价；输入分享码后才能看地图和站点"
        : "Listed in Routes with summary and reviews only; a code unlocks the map and stops",
    },
  ];

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      await ensureToken();
      setCover(await uploadPhoto(file));
    } catch (err) {
      console.error("Cover upload failed:", err);
      toast.error(
        isNetworkError(err)
          ? isZh ? "网络不稳定，封面没有上传，请重试" : "Connection lost. The cover was not uploaded"
          : err instanceof HttpError && err.body?.code === "PHOTO_LIMIT"
          ? isZh ? "照片数量已达账号上限" : "Your account has reached its photo limit"
          : isZh ? "封面上传失败，请换一张或稍后重试" : "The cover could not be uploaded. Try another or try again later"
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!packet) return;
    setSaving(true);
    try {
      await ensureToken();
      const newTitle = title.trim();
      const renamed = Boolean(newTitle) && newTitle !== getTitle(packet);
      // A link-only plan is an unlisted one, so a listed plan has to be taken down first.
      // Publishing as "private" also turns the link off, so it is skipped when nothing is listed.
      const publishMode: AccessMode | undefined =
        mode !== "link" ? mode : getAccessMode(packet) !== "private" ? "private" : undefined;
      await http.patch(`/api/packets/${packet.id}/publish`, {
        ...(publishMode ? { publishMode } : {}),
        ...(renamed ? { name: newTitle } : {}),
        description,
        coverImgUrl: cover.trim(),
        creatorContact: contact.trim(),
      });

      let shareCode = packet.shareCode || undefined;
      if (mode === "link" && savedMode !== "link") {
        const res = await http.post<{ data?: { shareCode?: string } }>(`/api/packets/${packet.id}/share`, {
          shareType: "free",
        });
        if (!res?.data?.shareCode) throw new Error("Sharing returned no code");
        shareCode = res.data.shareCode;
      }

      onSaved({
        isPublic: isListed,
        shareType: mode === "link" ? "free" : mode,
        shareCode,
        cost: "0.00",
        description,
        coverImgUrl: cover.trim() || undefined,
        creatorContact: contact.trim(),
        ...(renamed ? { name: newTitle } : {}),
      });
      toast.success(isZh ? "分享设置已保存" : "Sharing settings saved");
      // Otherwise stay open: the link to send (and, for codes, the next step) is now shown here
      if (mode === "private" || mode === savedMode) onOpenChange(false);
    } catch (err) {
      console.error("Failed to save sharing settings:", err);
      toast.error(
        isNetworkError(err)
          ? isZh ? "网络不稳定，没有保存，请重试" : "Connection lost. Nothing was saved, please try again"
          : err instanceof HttpError && err.status === 404
          ? isZh ? "找不到这条路线，可能已经删除，请刷新页面" : "This route was not found. It may have been deleted, so refresh the page"
          : err instanceof HttpError && err.status === 401
          ? isZh ? "登录已过期，请重新登录后再保存" : "Your session expired. Sign in again, then save"
          : isZh ? "保存失败，请稍后重试" : "Could not save. Try again later"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (await copyText(shareUrl)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(isZh ? "复制失败，请手动选中链接复制" : "Copy failed, please copy manually");
    }
  };

  const coverIsUrl = /^https?:\/\/\S+$/.test(cover.trim());

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
            <Share2 className="w-5 h-5 text-brand-600" aria-hidden="true" />
            {isZh ? "分享方式" : "Sharing"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-2" role="radiogroup" aria-label={isZh ? "谁可以看" : "Who can see it"}>
            {options.map((option) => {
              const Icon = option.icon;
              const active = mode === option.mode;
              return (
                <button
                  key={option.mode}
                  id={`share-mode-${option.mode}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setMode(option.mode)}
                  onKeyDown={(e) => {
                    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                    if (!step) return;
                    e.preventDefault();
                    const i = options.findIndex((o) => o.mode === option.mode);
                    const next = options[(i + step + options.length) % options.length].mode;
                    setMode(next);
                    document.getElementById(`share-mode-${next}`)?.focus();
                  }}
                  className={cn(
                    "w-full flex items-start gap-3 p-3 rounded-2xl border-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
                    active ? "border-brand-500 bg-brand-50/50" : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <Icon className={cn("w-4 h-4 mt-0.5 flex-shrink-0", active ? "text-brand-600" : "text-gray-400")} aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-gray-900">{option.title}</span>
                    <span className="block text-xs text-gray-500 mt-0.5 leading-relaxed">{option.desc}</span>
                  </span>
                  {/* The choice is marked by shape as well as color */}
                  {active ? (
                    <CircleCheck className="w-5 h-5 flex-shrink-0 text-brand-600" aria-hidden="true" />
                  ) : (
                    <span className="w-5 h-5 flex-shrink-0 rounded-full border-2 border-gray-200" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* What code-gating costs, before saving: codes are paid with credits */}
          {mode === "code_gated" && codeCosts && (
            <div className="rounded-2xl border border-brand-100 bg-brand-50/50 p-3 text-xs text-gray-700 space-y-1.5">
              <p className="font-semibold text-gray-900 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-brand-600" aria-hidden="true" />
                {isZh ? "读者要用分享码解锁，生成分享码要花积分" : "Readers unlock it with codes, which cost credits"}
              </p>
              <p className="leading-relaxed">
                {PASS_TYPES.map((type) => `${getPassLabel(type, isZh)} ${codeCosts[type]}`).join(isZh ? " · " : " · ")}
                {isZh ? " 积分 / 个" : " credits each"}
              </p>
              {balance !== null && (
                <p className={cn("leading-relaxed", shortOfCredits && "text-amber-800")}>
                  {isZh ? `你现在有 ${balance} 积分。` : `You have ${balance} ${balance === 1 ? "credit" : "credits"}.`}
                  {shortOfCredits && (
                    <>
                      {isZh ? "不够生成分享码，" : " Not enough for a code. "}
                      <Link href="/credits" className="tap-area font-semibold text-brand-700 underline underline-offset-2">
                        {isZh ? "去购买积分" : "Buy credits"}
                      </Link>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {endsFreeLink && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {isZh
                ? "保存后，之前发出的免费分享链接将无法再查看完整内容。"
                : "After saving, the free share link you sent earlier will no longer show the full content."}
            </p>
          )}

          {unlistsGatedRoute && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {isZh
                ? "保存后，这条路线会从精选路线下架，用阅读订阅看它的读者也会看不到。已经兑换 1 日码（到期前）或永久卡的读者不受影响。"
                : "After saving, this route leaves Routes and subscribers can no longer see it. Readers who redeemed a 1-day code (until it ends) or a permanent code keep access."}
            </p>
          )}

          {packet && mode !== "private" && mode !== savedMode && (
            <p className="text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2">
              {mode === "code_gated"
                ? isZh
                  ? "保存后可以复制路线链接，再去生成分享码。"
                  : "Save to get the route link, then create codes."
                : isZh
                ? "保存后可以复制分享链接。"
                : "Save to get the share link."}
            </p>
          )}

          {packet && mode === savedMode && shareUrl && (
            <div className="space-y-2.5 rounded-2xl bg-gray-50 border border-gray-200 p-3">
              <Label htmlFor="share-link" className="flex items-center justify-between text-xs font-bold text-gray-700">
                {isZh ? "分享链接" : "Share link"}
                {Boolean(packet.shareViews) && (
                  <span className="inline-flex items-center gap-1 font-medium text-gray-500">
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    {isZh ? `${packet.shareViews} 次浏览` : `${packet.shareViews} views`}
                  </span>
                )}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="share-link"
                  value={shareUrl}
                  readOnly
                  className="flex-1 min-w-0 h-10 rounded-xl bg-white font-mono text-xs"
                />
                <Button type="button" onClick={handleCopy} variant="outline" className="h-10 px-3 rounded-xl text-xs font-semibold bg-white">
                  {copied ? <Check className="w-4 h-4 mr-1" aria-hidden="true" /> : <Copy className="w-4 h-4 mr-1" aria-hidden="true" />}
                  {copied ? (isZh ? "已复制" : "Copied") : isZh ? "复制" : "Copy"}
                </Button>
              </div>
              {canUseShareSheet() && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => shareLink({ title: packet.title || packet.name, url: shareUrl })}
                  className="w-full h-11 rounded-xl bg-white border-brand-200 text-brand-700"
                >
                  <Share2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isZh ? "发送给朋友" : "Send to a friend"}
                </Button>
              )}
              {mode === "code_gated" && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-gray-600">
                    {isZh ? "对方打开后需要输入分享码。下一步：生成分享码，发给向你买码的读者。" : "People need a code after opening it. Next: create codes for readers who buy from you."}
                  </p>
                  {shortOfCredits ? (
                    <Button asChild className="w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold">
                      <Link href="/credits">
                        <Coins className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        {isZh ? "先购买积分" : "Buy credits first"}
                      </Link>
                    </Button>
                  ) : (
                    <Button asChild className="w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold">
                      <Link href={`/creator?guide=${packet.id}`}>
                        <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        {isZh ? "去生成分享码" : "Create codes"}
                        <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                  {shortOfCredits && (
                    <Link href={`/creator?guide=${packet.id}`} className="tap-area block text-center text-xs font-semibold text-brand-700 hover:underline">
                      {isZh ? "已经有积分？去生成分享码" : "Have credits? Create codes"}
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}

          {/* A saved copy keeps the original title; ask for one of the user's own before it goes out */}
          {askRename && (
            <div className="space-y-1.5">
              <Label htmlFor="access-title" className="text-xs font-bold text-gray-700">
                {isZh ? "路线名称" : "Route name"}
              </Label>
              <Input
                id="access-title"
                value={title}
                maxLength={255}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl h-10 text-sm"
              />
              <p className="flex items-start gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-hidden="true" />
                <span>
                  {packet?.copiedFrom
                    ? isZh
                      ? `这条路线保存自${packet.copiedFrom.creator ? ` ${getCreatorName(packet.copiedFrom.creator, true)} 的` : ""}「${packet.copiedFrom.name}」。分享前请换一个你自己的名字，并确认内容经过你的整理。`
                      : `This route was saved from “${packet.copiedFrom.name}”${packet.copiedFrom.creator ? ` by ${getCreatorName(packet.copiedFrom.creator, false)}` : ""}. Give it a name of your own, and make sure you reworked it, before sharing.`
                    : isZh
                    ? "这是一条保存来的路线副本。分享前请换一个你自己的名字。"
                    : "This is a saved copy of a route. Give it a name of your own before sharing."}
                </span>
              </p>
            </div>
          )}

          {mode !== "private" && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-gray-200 px-3 py-2">
              <span className="text-xs text-gray-600">
                {isZh ? "署名" : "Shown as"}{" "}
                <span className="font-bold text-gray-900">
                  {card ? card.displayName || (isZh ? "旅行创作者" : "Travel creator") : "…"}
                </span>
              </span>
              <Link href={PROFILE_HREF} className="tap-area text-xs font-semibold text-brand-700 hover:underline">
                {isZh ? "在创作者名片里修改" : "Edit on your creator card"}
              </Link>
            </div>
          )}

          {isListed && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="access-contact" className="text-xs font-bold text-gray-700">
                  {isZh ? "这条路线的联系方式（选填）" : "Contact for this route (optional)"}
                </Label>
                <Input
                  id="access-contact"
                  value={contact}
                  maxLength={160}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={
                    card?.contactInfo
                      ? isZh
                        ? `留空则用名片里的：${card.contactInfo}`
                        : `Left empty: ${card.contactInfo}`
                      : isZh
                      ? "例如：微信 planpingo / 小红书号"
                      : "e.g. WeChat, Instagram or email"
                  }
                  className="rounded-xl h-10 text-sm"
                />
                <p className="text-xs text-gray-600 leading-relaxed">
                  {card?.contactInfo
                    ? isZh
                      ? "留空则用名片里的联系方式。"
                      : "Left empty, the contact on your creator card is used."
                    : isZh
                    ? "留空则用名片里的联系方式，你的名片里还没有填。"
                    : "Left empty, the contact on your creator card is used; it is still empty."}{" "}
                  <Link href={PROFILE_HREF} className="tap-area font-semibold text-brand-700 hover:underline">
                    {isZh ? "编辑名片" : "Edit card"}
                  </Link>
                </p>
                <p className="text-xs text-amber-800">
                  {isZh
                    ? "显示在路线卡片和详情上，供读者联系你购买码；所有登录用户都能看到，不要填写身份证号、家庭住址等敏感信息。"
                    : "Shown on the route so readers can contact you for a code. Every signed-in user can see it, so don't enter ID numbers, home addresses or other sensitive details."}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="access-desc" className="text-xs font-bold text-gray-700">
                  {isZh ? "路线简介（未解锁也能看到）" : "Summary (visible before unlocking)"}
                </Label>
                <Textarea
                  id="access-desc"
                  rows={3}
                  value={description}
                  maxLength={1000}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isZh ? "介绍路线亮点和适合人群" : "What makes this route worth following?"}
                  className="rounded-xl text-sm"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-700">{isZh ? "封面（选填）" : "Cover (optional)"}</p>
                {coverIsUrl ? (
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cover.trim()}
                      alt={isZh ? "封面预览" : "Cover preview"}
                      className="h-28 w-full rounded-xl object-cover bg-gray-100 border border-gray-200"
                    />
                    <button
                      type="button"
                      onClick={() => setCover("")}
                      aria-label={isZh ? "移除封面" : "Remove cover"}
                      className="absolute top-0 right-0 w-11 h-11 flex items-start justify-end p-1.5"
                    >
                      <span className="w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center">
                        <X className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-gray-600">
                    {isZh ? "不选会用路线地图做封面。" : "Without one, the route map is used as the cover."}
                  </p>
                )}

                {/* Photos already on the stops: one tap makes a cover */}
                {stopPhotos && stopPhotos.length > 0 && (
                  <div role="group" aria-label={isZh ? "从站点照片里选" : "Pick from stop photos"}>
                    <p className="text-xs text-gray-600 mb-1.5">{isZh ? "从站点照片里选" : "Pick from stop photos"}</p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {stopPhotos.map((url, i) => {
                        const chosen = cover.trim() === url;
                        return (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setCover(url)}
                            aria-pressed={chosen}
                            aria-label={isZh ? `用第 ${i + 1} 张站点照片做封面` : `Use stop photo ${i + 1} as cover`}
                            className={cn(
                              "relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1",
                              chosen ? "border-brand-600" : "border-transparent"
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" loading="lazy" className="h-full w-full object-cover bg-gray-100" />
                            {chosen && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                                <Check className="w-5 h-5 text-white" aria-hidden="true" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {canUpload && (
                    <>
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) handleUpload(file);
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                        className="h-10 rounded-xl text-xs font-semibold"
                      >
                        {uploading ? (
                          <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <ImagePlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        )}
                        {uploading ? (isZh ? "上传中…" : "Uploading…") : isZh ? "上传照片" : "Upload a photo"}
                      </Button>
                    </>
                  )}
                  {!showCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setShowCoverUrl(true)}
                      className="tap-area text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {isZh ? "粘贴图片链接" : "Paste an image address"}
                    </button>
                  )}
                </div>
                {showCoverUrl && (
                  <Input
                    id="access-cover"
                    aria-label={isZh ? "封面图链接" : "Cover image address"}
                    value={cover}
                    onChange={(e) => setCover(e.target.value)}
                    placeholder="https://..."
                    className="rounded-xl h-10 text-sm"
                  />
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="rounded-xl">
            {isZh ? "关闭" : "Close"}
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || uploading}
            className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" /> : <Check className="w-4 h-4 mr-1.5" aria-hidden="true" />}
            {isZh ? "保存设置" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
