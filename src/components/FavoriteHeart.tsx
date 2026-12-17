"use client";

import React, { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The favourite heart. When it turns on it beats once, so the tap is answered right where the finger is;
 * turning off, or a page that loads already favourited, stays still.
 */
export function FavoriteHeart({ on, className }: { on: boolean; className?: string }) {
  const wasOn = useRef(on);
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    if (on && !wasOn.current) setBeat((n) => n + 1);
    wasOn.current = on;
  }, [on]);

  return (
    <Heart
      // A new key restarts the animation for every turn-on
      key={beat}
      aria-hidden="true"
      className={cn(
        className,
        on ? "fill-brand-600 text-brand-600" : "text-gray-500",
        beat > 0 && on && "animate-heart-beat"
      )}
    />
  );
}
