"use client";

import { useEffect, useState, type RefObject } from "react";
import s from "./home.module.css";

/**
 * Page-level motion for the homepage, all transform and opacity:
 * - `armed` turns on the entrance states once the page runs with motion allowed (without it every
 *   section simply shows in its final state);
 * - [data-rv] cards and the closing sheet are set down onto the mat as they scroll in;
 * - washi tape marked [data-par] drifts a few pixels against the scroll ("hero:" ones follow the
 *   page offset, the rest their own position in the viewport).
 * `deps` re-scans the page when sections appear later (the real routes load after mount).
 */
export function useHomeMotion(rootRef: RefObject<HTMLElement>, deps: unknown[]) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    setArmed(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !armed) return;

    const reveals = Array.from(root.querySelectorAll<HTMLElement>("[data-rv]")).filter((el) => !el.classList.contains(s.in));
    let io: IntersectionObserver | null = null;
    if (!("IntersectionObserver" in window)) reveals.forEach((el) => el.classList.add(s.in));
    else {
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add(s.in);
            io?.unobserve(entry.target);
          }),
        { threshold: 0.18, rootMargin: "0px 0px -6% 0px" }
      );
      reveals.forEach((el) => io?.observe(el));
    }

    const pars = Array.from(root.querySelectorAll<HTMLElement>("[data-par]")).map((el) => {
      const v = el.dataset.par || "0";
      const hero = v.startsWith("hero:");
      return { el, hero, f: parseFloat(hero ? v.slice(5) : v) };
    });
    let raf = 0;
    const frame = () => {
      raf = 0;
      const vh = window.innerHeight;
      // How far the page has scrolled, read from the page itself: the site layout scrolls inside
      // <main>, so window.scrollY stays 0
      const scrolled = Math.max(0, -root.getBoundingClientRect().top);
      const m = window.innerWidth <= 760 ? 0.6 : 1;
      for (const p of pars) {
        let y: number;
        if (p.hero) y = Math.max(-40, Math.min(40, -scrolled * p.f * m));
        else {
          const r = p.el.getBoundingClientRect();
          if (r.bottom < -100 || r.top > vh + 100) continue;
          y = Math.max(-18, Math.min(18, (r.top + r.height / 2 - vh / 2) * p.f * m));
        }
        p.el.style.translate = `0 ${y.toFixed(1)}px`;
      }
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("scroll", kick, { capture: true, passive: true });
    window.addEventListener("resize", kick);
    kick();

    return () => {
      io?.disconnect();
      document.removeEventListener("scroll", kick, { capture: true });
      window.removeEventListener("resize", kick);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, rootRef, ...deps]);

  return armed;
}
