"use client";

import React, { useEffect, useState } from "react";
import { useLanguageStore } from "@/store/languageStore";
import { X, Share, PlusSquare, Smartphone } from "lucide-react";

const DISMISS_KEY = "planpingo:pwa-prompt-dismissed-at";
const DISMISS_DAYS = 7;

export const InstallPwaPrompt: React.FC = () => {
  const { language } = useLanguageStore();
  const [visible, setVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Already running as standalone installed App -> never show
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    // Only show on mobile devices
    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua);
    const mobile = ios || /Android|Mobile/i.test(ua);
    if (!mobile) return;

    // Respect recent dismissal (7 days)
    try {
      const lastDismissed = window.localStorage.getItem(DISMISS_KEY);
      if (lastDismissed) {
        const diffDays = (Date.now() - Number(lastDismissed)) / (1000 * 60 * 60 * 24);
        if (diffDays < DISMISS_DAYS) return;
      }
    } catch {
      // ignore storage error
    }

    setIsIOS(ios);

    if (ios) {
      // Delay slightly so first paint stays super clean
      const timer = setTimeout(() => setVisible(true), 2500);
      return () => clearTimeout(timer);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const handleDismiss = () => {
    setVisible(false);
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
      setVisible(false);
    }
  };

  if (!visible) return null;

  return (
    <div className="md:hidden fixed top-[68px] left-3 right-3 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-purple-200 p-3 flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center flex-shrink-0 text-white shadow-sm">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-gray-900">
            {language === "zh"
              ? "添加到手机桌面，像原生 App 一样顺滑"
              : "Add PlanPinGo to Home Screen"}
          </p>
          {isIOS ? (
            <p className="text-[11px] text-gray-600 mt-0.5 leading-relaxed flex flex-wrap items-center gap-1">
              <span>{language === "zh" ? "点击底部" : "Tap"}</span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold">
                <Share className="w-3 h-3" />
                {language === "zh" ? "分享" : "Share"}
              </span>
              <span>→</span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold">
                <PlusSquare className="w-3 h-3" />
                {language === "zh" ? "添加到主屏幕" : "Add to Home Screen"}
              </span>
            </p>
          ) : (
            <div className="mt-1.5 flex items-center gap-2">
              <button
                onClick={handleAndroidInstall}
                className="px-3 py-1 rounded-lg bg-gradient-to-r from-purple-500 to-pink-500 text-white text-[11px] font-semibold shadow-sm"
              >
                {language === "zh" ? "立即添加到桌面" : "Install App"}
              </button>
              <span className="text-[11px] text-gray-400">
                {language === "zh" ? "全屏运行 · 避免误触返回" : "Full-screen experience"}
              </span>
            </div>
          )}
        </div>
        <button
          onClick={handleDismiss}
          className="p-1 text-gray-400 hover:text-gray-600 rounded-lg flex-shrink-0"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
