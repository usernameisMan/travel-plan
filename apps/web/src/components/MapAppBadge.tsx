import React from "react";
import type { MapApp } from "@/lib/mapUtils";

/** A plain initial for an external map app; emoji stood in for logos before */
export function MapAppBadge({ app }: { app: MapApp }) {
  return (
    <span
      aria-hidden="true"
      className="w-8 h-8 rounded-full border-[1.5px] border-ink bg-paper-warm text-ink text-sm font-semibold flex items-center justify-center flex-shrink-0"
    >
      {app.icon}
    </span>
  );
}
