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
  /** The stop to stamp on arrival */
  stopId?: string;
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
      <DialogContent className="j-paper sm:max-w-md rounded-card border-0 shadow-lift">
        <DialogHeader>
          <DialogTitle className="font-display font-normal text-[20px] leading-snug text-ink break-words pr-8">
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
              className="j-btn j-btn-primary w-full !justify-start !whitespace-normal gap-3 !p-3.5 !rounded-control text-left"
            >
              <Compass className="w-6 h-6 flex-shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-[15px] font-bold">{isZh ? "在这里导航" : "Navigate here"}</span>
                <span className="block text-xs font-medium text-ink">
                  {isZh ? "不用跳转 App，有语音播报" : "No other app needed, with voice guidance"}
                </span>
              </span>
            </button>
            <p className="text-xs text-ink-muted pt-2">{isZh ? "或用其他地图 App 打开：" : "Or open in another map app:"}</p>
            <div className="space-y-1.5 max-h-[40vh] supports-[height:1dvh]:max-h-[40dvh] overflow-y-auto">
              {apps.map((app) => (
                <button
                  key={app.name}
                  type="button"
                  onClick={() => {
                    openInMapApp(app, target);
                    onClose();
                  }}
                  className="w-full min-h-[52px] flex items-center gap-3 p-3 rounded-card border-[1.5px] border-ink/25 bg-paper hover:border-ink hover:bg-butter/[0.18] transition-colors text-left focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
                >
                  <MapAppBadge app={app} />
                  <span className="flex-1 font-semibold text-sm text-ink">{app.name}</span>
                  <ExternalLink className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
