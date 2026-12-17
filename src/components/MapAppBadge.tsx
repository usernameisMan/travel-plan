import React from "react";
import type { MapApp } from "@/lib/mapUtils";

/** A plain initial for an external map app; emoji stood in for logos before */
export function MapAppBadge({ app }: { app: MapApp }) {
  return (
    <span
      aria-hidden="true"
      className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 text-sm font-bold flex items-center justify-center flex-shrink-0"
    >
      {app.icon}
    </span>
  );
}
