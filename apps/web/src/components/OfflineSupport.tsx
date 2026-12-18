"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { WifiOff } from "lucide-react";
import { showOfflineNotice, useOfflineStore } from "@/lib/offlineTrips";
import { useLanguageStore } from "@/store/languageStore";

/** Registers the service worker and says when the page shows a copy saved on this device. */
export function OfflineSupport() {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const pathname = usePathname();
  const copySavedAt = useOfflineStore((state) => state.copySavedAt);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const update = () => setIsOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => () => showOfflineNotice(null), [pathname]);

  if (!isOffline && !copySavedAt) return null;

  const savedAt = copySavedAt
    ? new Date(copySavedAt).toLocaleString(isZh ? "zh-CN" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div
      role="status"
      data-nav-hide
      className="flex-shrink-0 relative z-20 flex items-center gap-2 px-4 py-1.5 bg-paper-warm border-b-[1.5px] border-dashed border-butter-deep/60 text-xs text-ink"
    >
      <WifiOff className="w-3.5 h-3.5 flex-shrink-0 text-ink-soft" aria-hidden="true" />
      <p className="flex-1 min-w-0">
        {savedAt
          ? isZh
            ? `连不上服务器，显示的是 ${savedAt} 保存的内容`
            : `Can't reach the server. Showing the copy saved ${savedAt}`
          : isZh
          ? "当前没有网络，地图和导航暂时不可用"
          : "You're offline. Maps and navigation need a connection"}
      </p>
      {!isOffline && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="tap-area flex-shrink-0 font-bold text-mint-deep underline underline-offset-2 hover:text-ink"
        >
          {isZh ? "刷新" : "Refresh"}
        </button>
      )}
    </div>
  );
}
