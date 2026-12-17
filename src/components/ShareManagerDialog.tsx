"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { Check, Copy, Eye, Globe, KeyRound, Link2, Loader2, Lock, Share2 } from "lucide-react";
import { http } from "@/lib/http";
import { getAccessMode, getShareMode, getSharePath, type AccessMode, type ShareMode } from "@/lib/access";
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
}

export interface ShareManagerUpdate {
  isPublic: boolean;
  shareType: AccessMode;
  shareCode?: string;
  cost: string;
  description: string;
  coverImgUrl?: string;
  creatorContact: string;
}

interface ShareManagerDialogProps {
  packet: ShareManagerPacket | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Must update `packet`: the link shown after saving comes from it */
  onSaved: (update: ShareManagerUpdate) => void;
}

/** One place for who can open a plan and for the link to send them. */
export function ShareManagerDialog({ packet, open, onOpenChange, onSaved }: ShareManagerDialogProps) {
  const { getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [mode, setMode] = useState<ShareMode>("private");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [cover, setCover] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  // Load the saved settings each time the dialog opens, not while the user is editing
  useEffect(() => {
    if (!open || !packet) return;
    setMode(getShareMode(packet));
    setDescription(packet.description || "");
    setContact(packet.creatorContact || "");
    setCover(packet.coverImgUrl || "");
    setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packet?.id]);

  // The name belongs to the account, not to this plan
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        if (!useAuthStore.getState().token) {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        }
        const res = await http.get<{ data?: { displayName?: string } }>("/api/creator/profile");
        // Keep what the user may have typed while this was loading
        if (!cancelled) setCreatorName((typed) => typed || res?.data?.displayName || "");
      } catch (err) {
        // Left empty, the saved name stays as it is
        console.error("Failed to load creator name:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, getAccessTokenSilently]);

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
      title: isZh ? "凭码解锁" : "Code-Gated",
      desc: isZh
        ? "展示在精选路线，只能看到简介和评价；输入分享码后才能看地图和站点"
        : "Listed in Routes with summary and reviews only; a code unlocks the map and stops",
    },
  ];

  const savedMode = getShareMode(packet);
  const sharePath = getSharePath(packet);
  const shareUrl = sharePath && typeof window !== "undefined" ? `${window.location.origin}${sharePath}` : "";
  const isListed = mode === "free" || mode === "code_gated";
  const hasLiveFreeLink = Boolean(packet?.shareCode) && packet?.shareType === "free";
  const endsFreeLink = hasLiveFreeLink && (mode === "private" || mode === "code_gated");

  const handleSave = async () => {
    if (!packet) return;
    setSaving(true);
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      // A link-only plan is an unlisted one, so a listed plan has to be taken down first.
      // Publishing as "private" also turns the link off, so it is skipped when nothing is listed.
      const publishMode: AccessMode | undefined =
        mode !== "link" ? mode : getAccessMode(packet) !== "private" ? "private" : undefined;
      await http.patch(`/api/packets/${packet.id}/publish`, {
        ...(publishMode ? { publishMode } : {}),
        description,
        coverImgUrl: cover.trim(),
        creatorContact: contact.trim(),
        creatorName: creatorName.trim(),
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
      });
      toast.success(isZh ? "分享设置已保存" : "Sharing settings saved");
      // Otherwise stay open: the link to send is now shown here
      if (mode === "private" || mode === savedMode) onOpenChange(false);
    } catch (err) {
      console.error("Failed to save sharing settings:", err);
      toast.error(isZh ? "保存失败，请重试" : "Failed to save, please try again");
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
            <Share2 className="w-5 h-5 text-brand-600" />
            {isZh ? "分享管理" : "Sharing"}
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
                    "w-full flex items-start gap-3 p-3 rounded-2xl border-2 text-left transition-colors",
                    active ? "border-brand-500 bg-brand-50/50" : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <Icon className={cn("w-4 h-4 mt-0.5 flex-shrink-0", active ? "text-brand-600" : "text-gray-400")} />
                  <span>
                    <span className="block text-sm font-bold text-gray-900">{option.title}</span>
                    <span className="block text-xs text-gray-500 mt-0.5 leading-relaxed">{option.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {endsFreeLink && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {isZh
                ? "保存后，之前发出的免费分享链接将无法再查看完整内容。"
                : "After saving, the free share link you sent earlier will no longer show the full content."}
            </p>
          )}

          {packet && mode !== "private" && mode !== savedMode && (
            <p className="text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2">
              {mode === "code_gated"
                ? isZh
                  ? "保存后可以复制路线链接，并生成分享码。"
                  : "Save to get the route link and create codes."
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
                    <Eye className="w-3.5 h-3.5" />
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
                <Button type="button" onClick={handleCopy} className="h-10 px-3 rounded-xl text-xs font-semibold">
                  {copied ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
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
                  <Share2 className="w-4 h-4 mr-1.5" />
                  {isZh ? "发送给朋友" : "Send to a friend"}
                </Button>
              )}
              {mode === "code_gated" && (
                <p className="text-xs text-gray-600">
                  {isZh ? "对方打开后需要输入分享码。" : "People need a code after opening it."}{" "}
                  <Link href={`/creator?guide=${packet.id}`} className="font-semibold text-brand-700 hover:underline">
                    {isZh ? "去生成分享码" : "Create codes"}
                  </Link>
                </p>
              )}
            </div>
          )}

          {mode !== "private" && (
            <div className="space-y-1.5">
              <Label htmlFor="access-name" className="text-xs font-bold text-gray-700">
                {isZh ? "创作者昵称（公开，用于你的全部路线）" : "Creator name (public, used on all your routes)"}
              </Label>
              <Input
                id="access-name"
                value={creatorName}
                maxLength={80}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder={isZh ? "不填则显示为「旅行创作者」" : "Left empty, it reads “Travel creator”"}
                className="rounded-xl h-9 text-sm"
              />
            </div>
          )}

          {isListed && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="access-contact" className="text-xs font-bold text-gray-700">
                  {isZh ? "联系方式（所有登录用户可见）" : "Contact (visible to all signed-in users)"}
                </Label>
                <Input
                  id="access-contact"
                  value={contact}
                  maxLength={160}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={isZh ? "例如：微信 planpingo / 小红书号" : "e.g. WeChat, Instagram or email"}
                  className="rounded-xl h-9 text-sm"
                />
                <p className="text-[11px] text-amber-700">
                  {isZh
                    ? "显示在路线卡片和详情上，供读者联系你购买码；会公开给所有登录用户，请注意隐私，不要填写身份证号、家庭住址等敏感信息。"
                    : "Shown on the route so readers can contact you for a code. Visible to every signed-in user, so don't enter ID numbers, home addresses or other sensitive details."}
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

              <div className="space-y-1.5">
                <Label htmlFor="access-cover" className="text-xs font-bold text-gray-700">
                  {isZh ? "封面图链接（选填）" : "Cover image URL (optional)"}
                </Label>
                <Input
                  id="access-cover"
                  value={cover}
                  onChange={(e) => setCover(e.target.value)}
                  placeholder="https://..."
                  className="rounded-xl h-9 text-sm"
                />
                {/^https?:\/\/\S+$/.test(cover.trim()) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover.trim()}
                    alt={isZh ? "封面预览" : "Cover preview"}
                    className="mt-1 h-24 w-full rounded-xl object-cover bg-gray-100 border border-gray-200"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    onLoad={(e) => {
                      e.currentTarget.style.display = "";
                    }}
                  />
                ) : (
                  <p className="text-xs text-gray-500">
                    {isZh ? "不填会用路线地图做封面。" : "Left empty, the route map is used as the cover."}
                  </p>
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
            disabled={saving}
            className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Check className="w-4 h-4 mr-1.5" />}
            {isZh ? "保存设置" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
