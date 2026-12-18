"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { X, Share, PlusSquare, Smartphone, MoreVertical, ExternalLink, Copy, Check } from "lucide-react";

const DISMISS_KEY = "planpingo:pwa-prompt-dismissed-at";
const DISMISS_DAYS = 7;

type PromptMode =
  | "hidden"
  | "wechat"
  | "ios-safari"
  | "ios-other"
  | "android-prompt"
  | "android-manual";

export const InstallPwaPrompt: React.FC = () => {
  const { language } = useLanguageStore();
  const pathname = usePathname();
  const [mode, setModeState] = useState<PromptMode>("hidden");
  // The banner takes up space, so it only comes in together with the next page. Showing it on the
  // page being read would push everything down under the visitor's finger.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const [readyPath, setReadyPath] = useState<string | null>(null);
  useEffect(() => {
    // Shown once, it may stay when the visitor comes back to the first page
    if (readyPath && pathname !== readyPath) setReadyPath("");
  }, [pathname, readyPath]);
  const setMode = (next: PromptMode) => {
    setModeState(next);
    setReadyPath((path) => path ?? pathnameRef.current);
  };
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 已作为独立 App 运行 -> 不再提示
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    const ua = window.navigator.userAgent;
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
    if (!isMobile) return;

    // 最近已关闭提示（7 天内）不再展示
    try {
      const lastDismissed = window.localStorage.getItem(DISMISS_KEY);
      if (lastDismissed) {
        const diffDays = (Date.now() - Number(lastDismissed)) / (1000 * 60 * 60 * 24);
        if (diffDays < DISMISS_DAYS) return;
      }
    } catch {
      // ignore storage error
    }

    // 微信内置浏览器：无法安装 PWA，引导用户在系统浏览器打开
    if (/MicroMessenger|wxwork/i.test(ua)) {
      const timer = setTimeout(() => setMode("wechat"), 1200);
      return () => clearTimeout(timer);
    }

    if (isIOS) {
      const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
      const timer = setTimeout(
        () => setMode(isOtherBrowser ? "ios-other" : "ios-safari"),
        2500
      );
      return () => clearTimeout(timer);
    }

    if (isAndroid) {
      let prompted = false;
      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        prompted = true;
        setDeferredPrompt(e);
        setMode("android-prompt");
      };
      window.addEventListener("beforeinstallprompt", handleBeforeInstall);

      // 若浏览器未触发安装事件（如部分国产浏览器），展示手动添加指引
      const fallbackTimer = setTimeout(() => {
        if (!prompted) setMode("android-manual");
      }, 2500);

      return () => {
        window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
        clearTimeout(fallbackTimer);
      };
    }
  }, []);

  const handleDismiss = () => {
    setMode("hidden");
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const handleAndroidInstall = async () => {
    if (!deferredPrompt) return;
    try {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } finally {
      setDeferredPrompt(null);
      setMode("hidden");
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = window.location.href;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        return;
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Map pages need every pixel on a phone, and people often arrive there just to look at one trip
  const isMapPage = /^\/(createTravelPlan|shared\/|travelPlans\/|packets\/)/.test(pathname || "");
  if (mode === "hidden" || isMapPage || pathname === readyPath) return null;

  const zh = language === "zh";

  return (
    <div className="md:hidden relative z-20 flex-shrink-0 px-3 pt-2 animate-in fade-in slide-in-from-top-2 duration-200 motion-reduce:slide-in-from-top-0">
      <div className="j-paper rounded-card shadow-card border-[1.5px] border-ink p-3 flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-full border-2 border-dashed border-peach-deep/70 flex items-center justify-center flex-shrink-0 text-peach-deep -rotate-6" aria-hidden="true">
          <Smartphone className="w-[18px] h-[18px]" />
        </div>
        <div className="flex-1 min-w-0">
          {mode === "wechat" && (
            <>
              <p className="text-xs font-bold text-ink">
                {zh ? "请在浏览器中打开，才能添加到桌面" : "Open in Browser to Add to Home Screen"}
              </p>
              <p className="text-micro text-ink-soft mt-0.5 leading-relaxed flex flex-wrap items-center gap-1">
                <span>{zh ? "点击右上角" : "Tap"}</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <MoreVertical className="w-3 h-3" />
                  ···
                </span>
                <span>→</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <ExternalLink className="w-3 h-3" />
                  {zh ? "在浏览器中打开" : "Open in Browser"}
                </span>
              </p>
              <div className="mt-1.5">
                <button
                  onClick={handleCopyLink}
                  className="tap-area inline-flex items-center gap-1 px-3 py-1.5 rounded-card border-[1.5px] border-ink bg-peach text-ink text-micro font-bold"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied
                    ? zh ? "已复制，粘贴到浏览器打开" : "Copied, paste in browser"
                    : zh ? "复制链接" : "Copy Link"}
                </button>
              </div>
            </>
          )}

          {mode === "ios-safari" && (
            <>
              <p className="text-xs font-bold text-ink">
                {zh ? "添加到手机桌面，像原生 App 一样顺滑" : "Add PlanPinGo to Home Screen"}
              </p>
              <p className="text-micro text-ink-soft mt-0.5 leading-relaxed flex flex-wrap items-center gap-1">
                <span>{zh ? "点击底部" : "Tap"}</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <Share className="w-3 h-3" />
                  {zh ? "分享" : "Share"}
                </span>
                <span>→</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <PlusSquare className="w-3 h-3" />
                  {zh ? "添加到主屏幕" : "Add to Home Screen"}
                </span>
              </p>
            </>
          )}

          {mode === "ios-other" && (
            <>
              <p className="text-xs font-bold text-ink">
                {zh ? "请用 Safari 打开后添加到桌面" : "Open in Safari to Add to Home Screen"}
              </p>
              <p className="text-micro text-ink-soft mt-0.5 leading-relaxed">
                {zh
                  ? "iPhone 仅 Safari 支持添加到主屏幕，请复制链接后在 Safari 中打开"
                  : "On iPhone only Safari supports adding to Home Screen. Copy the link and open it in Safari."}
              </p>
              <div className="mt-1.5">
                <button
                  onClick={handleCopyLink}
                  className="tap-area inline-flex items-center gap-1 px-3 py-1.5 rounded-card border-[1.5px] border-ink bg-peach text-ink text-micro font-bold"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied
                    ? zh ? "已复制链接" : "Link copied"
                    : zh ? "复制链接" : "Copy Link"}
                </button>
              </div>
            </>
          )}

          {mode === "android-prompt" && (
            <>
              <p className="text-xs font-bold text-ink">
                {zh ? "添加到手机桌面，像原生 App 一样顺滑" : "Add PlanPinGo to Home Screen"}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  onClick={handleAndroidInstall}
                  className="tap-area px-3 py-1.5 rounded-card border-[1.5px] border-ink bg-peach text-ink text-micro font-bold"
                >
                  {zh ? "立即添加到桌面" : "Install App"}
                </button>
                <span className="text-micro text-ink-muted">
                  {zh ? "全屏运行 · 避免误触返回" : "Full-screen experience"}
                </span>
              </div>
            </>
          )}

          {mode === "android-manual" && (
            <>
              <p className="text-xs font-bold text-ink">
                {zh ? "添加到手机桌面，像原生 App 一样顺滑" : "Add PlanPinGo to Home Screen"}
              </p>
              <p className="text-micro text-ink-soft mt-0.5 leading-relaxed flex flex-wrap items-center gap-1">
                <span>{zh ? "点击浏览器菜单" : "Tap browser menu"}</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <MoreVertical className="w-3 h-3" />
                  ⋮
                </span>
                <span>→</span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-ink/25 bg-paper-warm text-ink font-semibold">
                  <PlusSquare className="w-3 h-3" />
                  {zh ? "添加到主屏幕" : "Add to Home Screen"}
                </span>
              </p>
            </>
          )}
        </div>
        <button
          onClick={handleDismiss}
          className="tap-area p-1 text-ink-muted hover:text-ink rounded-lg flex-shrink-0"
          aria-label={zh ? "关闭" : "Dismiss"}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
