"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Coins,
  Copy,
  Eye,
  ImagePlus,
  KeyRound,
  QrCode,
  Share2,
  X,
} from "lucide-react";
import { http, HttpError, isNetworkError } from "@/lib/http";
import {
  formatPassEnd,
  getPassLabel,
  getShareMode,
  getShareModeCooldownEnd,
  getSharePath,
  MINTABLE_PASS_TYPES,
  type AccessMode,
  type PassType,
  type ShareMode,
} from "@/lib/access";
import { getCreatorName, type CreatorRef } from "@/lib/creators";
import type { CreditStore } from "@/lib/credits";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { isPhotoUploadEnabled, uploadPhoto } from "@/lib/photoUpload";
import { buildShareMessage, canUseShareSheet, copyText, shareLink } from "@/lib/shareLink";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { translations } from "@/lib/i18n";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { JournalButton, journalButtonClass } from "@/components/journal";
import { RouteQr } from "@/components/RouteQr";
import { SHARE_MODE_INK } from "@/components/ShareModeBadge";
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
  /** Last time it went out as free or code-gated; older servers do not send it (no cooldown shown) */
  shareModeChangedAt?: string | null;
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
  shareModeChangedAt?: string | null;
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

const PASS_TYPES: PassType[] = MINTABLE_PASS_TYPES;
const PROFILE_HREF = "/creator#profile-heading";
const MAX_COVER_CHOICES = 8;
// Older copies were saved with an English suffix
const COPY_SUFFIX = /\s*\(Copy\)\s*$/i;

const getTitle = (packet: ShareManagerPacket | null) => packet?.title || packet?.name || "";
const isCopy = (packet: ShareManagerPacket | null) =>
  Boolean(packet?.copiedFrom) || COPY_SUFFIX.test(getTitle(packet));

/** One place for who can open a plan and for the link to send them. */
export function ShareManagerDialog({ packet, open, onOpenChange, onSaved }: ShareManagerDialogProps) {
  const { getToken } = useAuth();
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
  const [showQr, setShowQr] = useState(false);
  // Read-only here: the name and default contact belong to the account and are edited on the creator card
  const [card, setCard] = useState<CreatorCard | null>(null);
  const [codeCosts, setCodeCosts] = useState<Record<PassType, number> | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [stopPhotos, setStopPhotos] = useState<string[] | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Set from a cooldown refusal, for when the plan passed in has no time (older list data)
  const [refusedUntil, setRefusedUntil] = useState<Date | null>(null);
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
    setShowQr(false);
    setRefusedUntil(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packet?.id]);

  const ensureToken = async () => {
    if (!useAuthStore.getState().token) {
      useAuthStore.getState().setToken(await getToken());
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
  // Copy and send the saved title and intro with the link, ready to paste into a chat or post
  const shareMessage = shareUrl
    ? buildShareMessage({
        title: getTitle(packet),
        description: packet?.description,
        url: shareUrl,
        codeGated: savedMode === "code_gated",
        isZh,
      })
    : "";
  const isListed = mode === "free" || mode === "code_gated";
  const hasLiveFreeLink = Boolean(packet?.shareCode) && savedMode === "free";
  const endsFreeLink = hasLiveFreeLink && (mode === "private" || mode === "code_gated");
  // Taking a code-gated route off the list ends subscriptions to it; passes already redeemed stay (backend resolveRouteAccess)
  const unlistsGatedRoute = savedMode === "code_gated" && mode === "private";
  // After going out as free or code-gated, access cannot change for 2 hours, except back to private (backend publish)
  const savedCooldownEnd = getShareModeCooldownEnd(packet?.shareModeChangedAt);
  const cooldownEnd =
    refusedUntil && refusedUntil.getTime() > Date.now() ? refusedUntil : savedCooldownEnd;
  const isLockedOut = (option: ShareMode) =>
    Boolean(cooldownEnd) && option !== "private" && option !== savedMode;
  const askRename = isCopy(packet) && mode !== "private";
  // A backend from before the 7-day pass sends no cost for it; it replaced the 1-credit 1-day code
  const passCost = (type: PassType) => codeCosts?.[type] ?? 1;
  const cheapestCode = codeCosts ? Math.min(...PASS_TYPES.map(passCost)) : null;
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

  const options: Array<{ mode: ShareMode; title: string; desc: string }> = [
    {
      mode: "private",
      title: isZh ? "仅自己可见" : "Only me",
      desc: isZh ? "不出现在精选路线，也没有分享链接" : "Not listed in Routes and no share link",
    },
    {
      mode: "free",
      title: isZh ? "免费公开" : "Public and free",
      desc: isZh ? "展示在精选路线，所有人可看完整内容" : "Listed in Routes, full content open to everyone",
    },
    {
      mode: "code_gated",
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
      const publishMode: AccessMode = mode;
      const res = await http.patch<{ data?: { shareModeChangedAt?: string | null } }>(
        `/api/packets/${packet.id}/publish`,
        {
          publishMode,
          ...(renamed ? { name: newTitle } : {}),
          description,
          coverImgUrl: cover.trim(),
          creatorContact: contact.trim(),
        }
      );
      const changedAt = res?.data?.shareModeChangedAt;

      onSaved({
        isPublic: isListed,
        shareType: mode,
        shareCode: packet.shareCode || undefined,
        // Older servers do not send it: keep what the plan had
        ...(changedAt !== undefined ? { shareModeChangedAt: changedAt } : {}),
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
      const cooldownRefused = err instanceof HttpError && err.body?.code === "SHARE_MODE_COOLDOWN";
      if (cooldownRefused && err instanceof HttpError) {
        const retryAt = err.body?.retryAt;
        const until = typeof retryAt === "string" ? new Date(retryAt) : null;
        if (until && !Number.isNaN(until.getTime())) setRefusedUntil(until);
        // Back to the saved choice, so the other fields can still be saved
        setMode(savedMode);
      }
      toast.error(
        isNetworkError(err)
          ? isZh ? "网络不稳定，没有保存，请重试" : "Connection lost. Nothing was saved, please try again"
          : err instanceof HttpError && err.status === 404
          ? isZh ? "找不到这条路线，可能已经删除，请刷新页面" : "This route was not found. It may have been deleted, so refresh the page"
          : cooldownRefused
          ? isZh
            ? "分享方式 2 小时内只能设置一次，没有保存，请稍后再改"
            : "Sharing can be set once every 2 hours. Nothing was saved, try again later"
          : err instanceof HttpError && err.status === 401
          ? isZh ? "登录已过期，请重新登录后再保存" : "Your session expired. Sign in again, then save"
          : isZh ? "保存失败，请稍后重试" : "Could not save. Try again later"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (await copyText(shareMessage)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(isZh ? "复制失败，请手动选中链接复制" : "Copy failed, please copy manually");
    }
  };

  const coverIsUrl = /^https?:\/\/\S+$/.test(cover.trim());

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="j-paper border-0 bg-paper rounded-sheet shadow-sheet sm:max-w-md max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-2xl font-normal text-ink">
            <Share2 className="w-5 h-5 text-mint-deep" aria-hidden="true" />
            {isZh ? "分享方式" : "Sharing"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-2" role="radiogroup" aria-label={isZh ? "谁可以看" : "Who can see it"}>
            {options.map((option) => {
              const ink = SHARE_MODE_INK[option.mode];
              const Icon = ink.icon;
              const active = mode === option.mode;
              const locked = isLockedOut(option.mode);
              return (
                <button
                  key={option.mode}
                  id={`share-mode-${option.mode}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-disabled={locked || undefined}
                  aria-describedby={locked ? "share-mode-cooldown" : undefined}
                  tabIndex={active ? 0 : -1}
                  onClick={() => !locked && setMode(option.mode)}
                  onKeyDown={(e) => {
                    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                    if (!step) return;
                    e.preventDefault();
                    const choices = options.filter((o) => !isLockedOut(o.mode));
                    const i = choices.findIndex((o) => o.mode === option.mode);
                    if (i < 0) return;
                    const next = choices[(i + step + choices.length) % choices.length].mode;
                    setMode(next);
                    document.getElementById(`share-mode-${next}`)?.focus();
                  }}
                  className={cn(
                    "w-full min-h-[44px] flex items-start gap-3 p-3 rounded-card text-left transition-colors",
                    "focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-sky-deep",
                    active
                      ? cn("border-2 border-ink shadow-card", ink.wash)
                      : locked
                      ? "border-[1.5px] border-dashed border-ink/25 bg-paper opacity-55 cursor-not-allowed"
                      : "border-[1.5px] border-dashed border-ink/35 bg-paper hover:border-solid hover:border-ink/70"
                  )}
                >
                  <Icon className={cn("w-4 h-4 mt-0.5 flex-shrink-0", active ? ink.text : "text-ink-muted")} aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-ink">{option.title}</span>
                    <span className="block text-xs text-ink-soft mt-0.5 leading-relaxed">{option.desc}</span>
                  </span>
                  {/* The choice is marked by shape as well as color */}
                  {active ? (
                    <span
                      className={cn(
                        "w-6 h-6 flex-shrink-0 rounded-full border-2 border-current flex items-center justify-center -rotate-12",
                        "motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-150 motion-safe:duration-300",
                        ink.text === "text-ink-muted" ? "text-ink" : ink.text
                      )}
                      aria-hidden="true"
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="w-6 h-6 flex-shrink-0 rounded-full border-[1.5px] border-dashed border-ink/40" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Shown only while another public choice is locked; going back to private is always open */}
          {cooldownEnd && (
            <p
              id="share-mode-cooldown"
              className="text-xs text-ink-soft border-[1.5px] border-dashed border-ink/25 rounded-card px-3 py-2 leading-relaxed"
            >
              {isZh
                ? `分享方式设置后 2 小时内不能改成其他公开方式，${formatPassEnd(cooldownEnd.toISOString(), true)} 后可再修改。改为「仅自己可见」随时可以；简介、封面和联系方式照常能改。`
                : `Sharing can change to another public option after ${formatPassEnd(cooldownEnd.toISOString(), false)} (2 hours after it was set). Only me is always available, and the summary, cover and contact can still be edited.`}
            </p>
          )}

          {/* What code-gating costs, before saving: codes are paid with credits */}
          {mode === "code_gated" && codeCosts && (
            <div className="rounded-card border-[1.5px] border-dashed border-peach-deep/50 bg-peach/[0.07] p-3 text-xs text-ink-soft space-y-1.5">
              <p className="font-bold text-ink flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-peach-deep" aria-hidden="true" />
                {isZh ? "开通 7 天私密访问权限" : "Open a 7-day private pass"}
              </p>
              <p className="leading-relaxed">
                {PASS_TYPES.map((type, i) => (
                  <React.Fragment key={type}>
                    {i > 0 && " · "}
                    {getPassLabel(type, isZh)}{" "}
                    <span className="font-round text-sm font-semibold tabular-nums text-ink">{passCost(type)}</span>
                  </React.Fragment>
                ))}
                {isZh ? " 积分 / 人" : " credit per person"}
              </p>
              <p className="leading-relaxed text-ink">{translations[language].protectWhyPay}</p>
              <p className="leading-relaxed">
                {isZh
                  ? "点击生成「一次性专属邀请链接」发给读者，对方点开登录即可自动解锁 7 天查看与导航权限；也可在权限管理中按用户名直接添加。"
                  : "Create a one-time invite link and send it to a reader: they open it, sign in, and get 7 days to view and navigate the route. You can also add people by username under access management."}
              </p>
              {balance !== null && (
                <p className={cn("leading-relaxed", shortOfCredits && "text-peach-deep")}>
                  {isZh ? "你现在有 " : "You have "}
                  <span className="font-round text-sm font-semibold tabular-nums">{balance}</span>
                  {isZh ? " 积分。" : ` ${balance === 1 ? "credit" : "credits"}.`}
                  {shortOfCredits && (
                    <>
                      {isZh ? "不够开通权限，" : " Not enough for a pass. "}
                      <Link href="/credits" className="tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep">
                        {isZh ? "去购买积分" : "Buy credits"}
                      </Link>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {endsFreeLink && (
            <p className="text-xs text-ink bg-butter/20 border-[1.5px] border-butter-deep rounded-card px-3 py-2">
              {isZh
                ? "保存后，之前发出的免费分享链接将无法再查看完整内容。"
                : "After saving, the free share link you sent earlier will no longer show the full content."}
            </p>
          )}

          {unlistsGatedRoute && (
            <p className="text-xs text-ink bg-butter/20 border-[1.5px] border-butter-deep rounded-card px-3 py-2">
              {isZh
                ? "保存后，这条路线会从精选路线下架，用阅读订阅看它的读者也会看不到。已经兑换 1 日码（到期前）或永久卡的读者不受影响。"
                : "After saving, this route leaves Routes and subscribers can no longer see it. Readers who redeemed a 1-day code (until it ends) or a permanent code keep access."}
            </p>
          )}

          {packet && mode !== "private" && mode !== savedMode && (
            <p className="text-xs text-ink-soft border-[1.5px] border-dashed border-ink/25 rounded-card px-3 py-2">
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
            <div className="space-y-2.5 rounded-card bg-mat/40 border-[1.5px] border-dashed border-ink/30 p-3">
              <label htmlFor="share-link" className="flex items-center justify-between text-xs font-bold text-ink">
                {isZh ? "分享链接" : "Share link"}
                {Boolean(packet.shareViews) && (
                  <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-round text-sm font-semibold tabular-nums text-ink">{packet.shareViews}</span>
                    {isZh ? " 次浏览" : " views"}
                  </span>
                )}
              </label>
              <div className="flex gap-2">
                <input
                  id="share-link"
                  value={shareUrl}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                  className="j-field flex-1 min-w-0 min-h-[44px] text-base sm:text-xs"
                />
                <JournalButton variant="paper" onClick={handleCopy} className="px-3 text-sm">
                  {copied ? <Check className="w-4 h-4 text-mint-deep" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  {copied ? (isZh ? "已复制" : "Copied") : isZh ? "复制" : "Copy"}
                </JournalButton>
              </div>
              <p className="text-xs text-ink-soft">
                {isZh ? "复制时会带上路线标题和介绍，可以直接粘贴发出。" : "Copying adds the route's title and intro, ready to paste and send."}
              </p>
              <JournalButton variant="paper" onClick={() => setShowQr((shown) => !shown)} aria-expanded={showQr} className="w-full">
                <QrCode className="w-4 h-4" aria-hidden="true" />
                {showQr ? (isZh ? "收起二维码" : "Hide QR code") : isZh ? "小程序二维码" : "Mini program QR code"}
              </JournalButton>
              {showQr && <RouteQr url={shareUrl} title={getTitle(packet)} isZh={isZh} />}
              {canUseShareSheet() && (
                <JournalButton
                  variant="paper"
                  onClick={() => shareLink({ title: packet.title || packet.name, url: shareUrl, text: shareMessage })}
                  className="w-full"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  {isZh ? "发送给朋友" : "Send to a friend"}
                </JournalButton>
              )}
              {mode === "code_gated" && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-ink-soft">
                    {isZh ? "对方打开后需要先解锁。下一步：开通 7 天私密访问权限，把一次性专属邀请链接发给读者。" : "People need a pass after opening it. Next: open 7-day private passes and send readers their one-time invite links."}
                  </p>
                  {shortOfCredits ? (
                    <Link href="/credits" className={journalButtonClass("paper", "md", "w-full")}>
                      <Coins className="w-4 h-4" aria-hidden="true" />
                      {isZh ? "先购买积分" : "Buy credits first"}
                    </Link>
                  ) : (
                    <Link href={`/creator?guide=${packet.id}`} className={journalButtonClass("paper", "md", "w-full")}>
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                      {isZh ? "去生成分享码" : "Create codes"}
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  )}
                  {shortOfCredits && (
                    <Link href={`/creator?guide=${packet.id}`} className="tap-area block text-center text-xs font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2">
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
              <label htmlFor="access-title" className="block text-xs font-bold text-ink">
                {isZh ? "路线名称" : "Route name"}
              </label>
              <input
                id="access-title"
                value={title}
                maxLength={255}
                onChange={(e) => setTitle(e.target.value)}
                className="j-field text-base sm:text-sm"
              />
              <p className="flex items-start gap-1.5 text-xs text-ink bg-butter/20 border-[1.5px] border-butter-deep rounded-card px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-peach-deep" aria-hidden="true" />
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
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-card border-[1.5px] border-dashed border-ink/25 px-3 py-2">
              <span className="text-xs text-ink-soft">
                {isZh ? "署名" : "Shown as"}{" "}
                <span className="font-bold text-ink">
                  {card ? card.displayName || (isZh ? "旅行创作者" : "Travel creator") : "…"}
                </span>
              </span>
              <Link href={PROFILE_HREF} className="tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep text-xs">
                {isZh ? "在创作者名片里修改" : "Edit on your creator card"}
              </Link>
            </div>
          )}

          {isListed && (
            <>
              <div className="space-y-1.5">
                <label htmlFor="access-contact" className="block text-xs font-bold text-ink">
                  {isZh ? "这条路线的联系方式（选填）" : "Contact for this route (optional)"}
                </label>
                <input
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
                  className="j-field text-base sm:text-sm"
                />
                <p className="text-xs text-ink-soft leading-relaxed">
                  {card?.contactInfo
                    ? isZh
                      ? "留空则用名片里的联系方式。"
                      : "Left empty, the contact on your creator card is used."
                    : isZh
                    ? "留空则用名片里的联系方式，你的名片里还没有填。"
                    : "Left empty, the contact on your creator card is used; it is still empty."}{" "}
                  <Link href={PROFILE_HREF} className="tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep">
                    {isZh ? "编辑名片" : "Edit card"}
                  </Link>
                </p>
                <p className="text-xs text-peach-deep">
                  {isZh
                    ? "显示在路线卡片和详情上，供读者联系你；所有登录用户都能看到，不要填写身份证号、家庭住址等敏感信息。"
                    : "Shown on the route so readers can contact you. Every signed-in user can see it, so don't enter ID numbers, home addresses or other sensitive details."}
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="access-desc" className="block text-xs font-bold text-ink">
                  {isZh ? "路线简介（未解锁也能看到）" : "Summary (visible before unlocking)"}
                </label>
                <textarea
                  id="access-desc"
                  rows={3}
                  value={description}
                  maxLength={1000}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isZh ? "介绍路线亮点和适合人群" : "What makes this route worth following?"}
                  className="j-field text-base sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">{isZh ? "封面（选填）" : "Cover (optional)"}</p>
                {coverIsUrl ? (
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cover.trim()}
                      alt={isZh ? "封面预览" : "Cover preview"}
                      className="h-28 w-full rounded-cover object-cover bg-mat border-[1.5px] border-ink/20"
                    />
                    <button
                      type="button"
                      onClick={() => setCover("")}
                      aria-label={isZh ? "移除封面" : "Remove cover"}
                      className="absolute top-0 right-0 w-11 h-11 flex items-start justify-end p-1.5"
                    >
                      <span className="w-7 h-7 rounded-full bg-ink/80 text-paper flex items-center justify-center">
                        <X className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-ink-soft">
                    {isZh ? "不选会用路线地图做封面。" : "Without one, the route map is used as the cover."}
                  </p>
                )}

                {/* Photos already on the stops: one tap makes a cover */}
                {stopPhotos && stopPhotos.length > 0 && (
                  <div role="group" aria-label={isZh ? "从站点照片里选" : "Pick from stop photos"}>
                    <p className="text-xs text-ink-soft mb-1.5">{isZh ? "从站点照片里选" : "Pick from stop photos"}</p>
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
                              "relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-cover border-2 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
                              chosen ? "border-ink" : "border-transparent"
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" loading="lazy" className="h-full w-full object-cover bg-mat" />
                            {chosen && (
                              <span className="absolute inset-0 flex items-center justify-center bg-ink/35">
                                <Check className="w-5 h-5 text-paper" aria-hidden="true" />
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
                      <JournalButton
                        variant="paper"
                        size="sm"
                        loading={uploading}
                        onClick={() => fileRef.current?.click()}
                        className="min-h-[44px]"
                      >
                        {!uploading && <ImagePlus className="w-4 h-4" aria-hidden="true" />}
                        {uploading ? (isZh ? "上传中…" : "Uploading…") : isZh ? "上传照片" : "Upload a photo"}
                      </JournalButton>
                    </>
                  )}
                  {!showCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setShowCoverUrl(true)}
                      className="tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep text-xs"
                    >
                      {isZh ? "粘贴图片链接" : "Paste an image address"}
                    </button>
                  )}
                </div>
                {showCoverUrl && (
                  <input
                    id="access-cover"
                    aria-label={isZh ? "封面图链接" : "Cover image address"}
                    value={cover}
                    onChange={(e) => setCover(e.target.value)}
                    placeholder="https://..."
                    className="j-field text-base sm:text-sm"
                  />
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter className="flex justify-end gap-2">
          <JournalButton variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            {isZh ? "关闭" : "Close"}
          </JournalButton>
          <JournalButton variant="primary" onClick={handleSave} disabled={uploading} loading={saving}>
            {!saving && <Check className="w-4 h-4" aria-hidden="true" />}
            {isZh ? "保存设置" : "Save"}
          </JournalButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
