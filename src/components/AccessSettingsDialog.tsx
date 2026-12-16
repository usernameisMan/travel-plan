"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { Check, Globe, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { http } from "@/lib/http";
import { getAccessMode, type AccessMode } from "@/lib/access";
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

export interface AccessSettingsPacket {
  id: string | number;
  isPublic?: boolean;
  shareType?: string;
  shareCode?: string | null;
  cost?: string | null;
  description?: string;
  coverImgUrl?: string | null;
  creatorContact?: string;
}

export interface AccessSettingsUpdate {
  isPublic: boolean;
  shareType: AccessMode;
  cost: string;
  description: string;
  coverImgUrl?: string;
  creatorContact: string;
}

interface AccessSettingsDialogProps {
  packet: AccessSettingsPacket | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (update: AccessSettingsUpdate) => void;
}

export function AccessSettingsDialog({ packet, open, onOpenChange, onSaved }: AccessSettingsDialogProps) {
  const { getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [mode, setMode] = useState<AccessMode>("private");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [cover, setCover] = useState("");
  const [saving, setSaving] = useState(false);

  // Load the saved settings each time the dialog opens, not while the user is editing
  useEffect(() => {
    if (!open || !packet) return;
    setMode(getAccessMode(packet));
    setDescription(packet.description || "");
    setContact(packet.creatorContact || "");
    setCover(packet.coverImgUrl || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packet?.id]);

  const options: Array<{ mode: AccessMode; icon: typeof Lock; title: string; desc: string }> = [
    {
      mode: "private",
      icon: Lock,
      title: isZh ? "私密草稿" : "Private draft",
      desc: isZh ? "仅自己可见，不出现在精选路线" : "Only you can see it",
    },
    {
      mode: "free",
      icon: Globe,
      title: isZh ? "彻底免费" : "Completely free",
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

  const handleSave = async () => {
    if (!packet) return;
    setSaving(true);
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      await http.patch(`/api/packets/${packet.id}/publish`, {
        publishMode: mode,
        description,
        coverImgUrl: cover.trim(),
        creatorContact: contact.trim(),
      });
      onSaved({
        isPublic: mode !== "private",
        shareType: mode,
        cost: "0.00",
        description,
        coverImgUrl: cover.trim() || undefined,
        creatorContact: contact.trim(),
      });
      onOpenChange(false);
      toast.success(isZh ? "访问权限已保存" : "Access settings saved");
    } catch (err) {
      console.error("Failed to save access settings:", err);
      toast.error(isZh ? "保存失败，请重试" : "Failed to save, please try again");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
            <ShieldCheck className="w-5 h-5 text-purple-600" />
            {isZh ? "访问权限设置" : "Access Control"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-2" role="radiogroup" aria-label={isZh ? "访问权限" : "Access mode"}>
            {options.map((option) => {
              const Icon = option.icon;
              const active = mode === option.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMode(option.mode)}
                  className={cn(
                    "w-full flex items-start gap-3 p-3 rounded-2xl border-2 text-left transition-colors",
                    active ? "border-purple-500 bg-purple-50/50" : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <Icon className={cn("w-4 h-4 mt-0.5 flex-shrink-0", active ? "text-purple-600" : "text-gray-400")} />
                  <span>
                    <span className="block text-sm font-bold text-gray-900">{option.title}</span>
                    <span className="block text-xs text-gray-500 mt-0.5 leading-relaxed">{option.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {packet?.shareCode && mode !== "free" && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {isZh
                ? "保存后，之前发出的免费分享链接将无法再查看完整内容。"
                : "After saving, the free share link you sent earlier will no longer show the full content."}
            </p>
          )}

          {mode === "code_gated" && packet && (
            <p className="text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2">
              {isZh ? "保存后，到「解锁码管理」生成 1 日码或永久卡。" : "After saving, create 1-day or permanent codes in Access codes."}{" "}
              <Link href={`/creator?guide=${packet.id}`} className="font-semibold text-purple-700 hover:underline">
                {isZh ? "去批量生成解锁码" : "Generate codes"}
              </Link>
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="access-contact" className="text-xs font-bold text-gray-700">
              {isZh ? "联系方式（公开显示在路线卡片上）" : "Contact (shown publicly on the route card)"}
            </Label>
            <Input
              id="access-contact"
              value={contact}
              maxLength={160}
              onChange={(e) => setContact(e.target.value)}
              placeholder={isZh ? "例如：微信 planpingo / 小红书号" : "e.g. WeChat, Instagram or email"}
              className="rounded-xl h-9 text-sm"
            />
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
          </div>
        </div>

        <DialogFooter className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="rounded-xl">
            {isZh ? "取消" : "Cancel"}
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Check className="w-4 h-4 mr-1.5" />}
            {isZh ? "保存设置" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
