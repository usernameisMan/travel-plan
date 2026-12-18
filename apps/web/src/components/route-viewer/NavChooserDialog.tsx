"use client";

import React, { useMemo } from "react";
import { Compass, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MapAppBadge } from "@/components/MapAppBadge";
import { getAvailableMapApps, openInMapApp } from "@/lib/mapUtils";

export interface NavTarget {
  title: string;
  lng: number;
  lat: number;
}

/** How to get to a stop: in-app navigation first, then the phone's map apps (Chinese apps first in China) */
export function NavChooserDialog({
  target,
  onClose,
  onStartInApp,
  isZh,
}: {
  target: NavTarget | null;
  onClose: () => void;
  onStartInApp: (target: NavTarget) => void;
  isZh: boolean;
}) {
  const apps = useMemo(() => (target ? getAvailableMapApps(target) : []), [target]);

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base break-words pr-6">
            {isZh ? `导航前往：${target?.title || ""}` : `Navigate to ${target?.title || ""}`}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isZh ? "选择在这里导航，或用其他地图 App 打开" : "Navigate here, or open another map app"}
          </DialogDescription>
        </DialogHeader>
        {target && (
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => onStartInApp(target)}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
            >
              <Compass className="w-6 h-6 flex-shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-sm font-bold">{isZh ? "在这里导航" : "Navigate here"}</span>
                <span className="block text-xs text-white/85">
                  {isZh ? "不用跳转 App，有语音播报" : "No other app needed, with voice guidance"}
                </span>
              </span>
            </button>
            <p className="text-xs text-gray-500 pt-1">{isZh ? "或用其他地图 App 打开：" : "Or open in another map app:"}</p>
            <div className="space-y-1.5 max-h-[40vh] supports-[height:1dvh]:max-h-[40dvh] overflow-y-auto">
              {apps.map((app) => (
                <button
                  key={app.name}
                  type="button"
                  onClick={() => {
                    openInMapApp(app, target);
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-200 hover:border-brand-300 hover:bg-brand-50/50 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                >
                  <MapAppBadge app={app} />
                  <span className="flex-1 font-semibold text-sm text-gray-800">{app.name}</span>
                  <ExternalLink className="h-4 w-4 text-gray-500" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
