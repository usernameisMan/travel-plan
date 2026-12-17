"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/*
 * Motion helpers. The timing tokens live in src/app/globals.css (--ease-out, --dur-*); keep the numbers
 * here in step with them. Motion explains a change, it never decorates: see DESIGN.md.
 */

/** Same curve as --ease-out: a confident arrival that settles without bounce */
export const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Read at the moment an animation is about to start (the setting can change while the page is open) */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A selection block that slides to the active tab instead of jumping. Pass `containerRef` as the `ref` of a
 * positioned (`relative`) tab row, render `<span ref={indicatorRef} />` inside it, and mark the active tab
 * with `data-indicator-active="true"`. `underline` sizes the block as a 2px bar under the tab.
 * The first placement and any resize snap into place; only a change of `activeKey` animates. The row may
 * mount later than the component (after data loads): `containerRef` is a callback ref for that reason.
 */
export function useSlidingIndicator<C extends HTMLElement = HTMLDivElement>(
  activeKey: unknown,
  { underline = false }: { underline?: boolean } = {}
) {
  const [container, setContainer] = useState<C | null>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const placedKey = useRef<{ key: unknown } | null>(null);

  const place = (animate: boolean) => {
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;
    const active = container.querySelector<HTMLElement>('[data-indicator-active="true"]');
    if (!active) {
      indicator.style.opacity = "0";
      return;
    }
    if (!animate) indicator.style.transition = "none";
    const height = underline ? 2 : active.offsetHeight;
    const top = underline ? active.offsetTop + active.offsetHeight - 2 : active.offsetTop;
    indicator.style.width = `${active.offsetWidth}px`;
    indicator.style.height = `${height}px`;
    indicator.style.transform = `translate(${active.offsetLeft}px, ${top}px)`;
    indicator.style.opacity = "1";
    if (!animate) {
      // Commit the jump before the transition comes back
      void indicator.offsetWidth;
      indicator.style.transition = "";
    }
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useIsoLayoutEffect(() => {
    if (!container) return;
    const animate = placedKey.current !== null && placedKey.current.key !== activeKey;
    placeRef.current(animate);
    placedKey.current = { key: activeKey };
  }, [activeKey, container]);

  // Tabs change width with the language, the font loading in, or the row wrapping: follow without animating
  useEffect(() => {
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => placeRef.current(false));
    observer.observe(container);
    // Not the block itself: it changes size on purpose while it slides
    Array.from(container.children).forEach((child) => child !== indicatorRef.current && observer.observe(child));
    return () => observer.disconnect();
  }, [container]);

  return { containerRef: setContainer as (el: C | null) => void, indicatorRef };
}

/** Classes for the sliding block itself; add the colour, radius and shadow at the call site */
export const indicatorClass =
  "pointer-events-none absolute left-0 top-0 opacity-0 transition-[transform,width,height,opacity] duration-300 ease-out-expo motion-reduce:transition-none";

/**
 * Drop a freshly placed map pin onto its spot (the pin's tip stays the anchor). `el` must not be the element
 * handed to mapboxgl.Marker: Mapbox positions that one with its own transform.
 */
export function dropPin(el: HTMLElement, delay = 0) {
  if (prefersReducedMotion() || typeof el.animate !== "function") return;
  el.style.transformOrigin = "50% 100%";
  el.animate(
    [
      { transform: "translateY(-14px) scale(0.92)", opacity: 0 },
      { transform: "translateY(1px) scale(1)", opacity: 1, offset: 0.65 },
      { transform: "translateY(0) scale(1)", opacity: 1 },
    ],
    { duration: 420, delay, easing: EASE_OUT, fill: "backwards" }
  );
}
