"use client";

import { useEffect, useRef } from "react";
import { HandStamp, INK_FINE } from "./InkDefs";
import s from "./home.module.css";

const INKS = ["#3FAF8F", "#F2836B", "#5B9BD5", "#D99A1E", "#F2836B"];

// Impression motifs, in the order they are pressed: panda, bamboo leaf, teacup, lantern, ticket
const MOTIFS = [
  '<circle cx="32" cy="32" r="27" stroke-width="2.6"/><circle cx="21" cy="22" r="5" fill="currentColor" stroke="none"/><circle cx="43" cy="22" r="5" fill="currentColor" stroke="none"/><ellipse cx="32" cy="35" rx="14" ry="12" stroke-width="2.4" fill="#FFFDF9"/><ellipse cx="26.5" cy="34" rx="3.4" ry="4.6" transform="rotate(-25 26.5 34)" fill="currentColor" stroke="none"/><ellipse cx="37.5" cy="34" rx="3.4" ry="4.6" transform="rotate(25 37.5 34)" fill="currentColor" stroke="none"/><ellipse cx="32" cy="40" rx="2.2" ry="1.6" fill="currentColor" stroke="none"/>',
  '<circle cx="32" cy="32" r="27" stroke-width="2.6"/><path d="M20 46 Q22 22 46 16 Q44 40 20 46 Z" stroke-width="2.4" fill="currentColor" fill-opacity=".28"/><path d="M20 46 L40 24" stroke-width="2" stroke-linecap="round"/>',
  '<circle cx="32" cy="32" r="27" stroke-width="2.6" stroke-dasharray="0.1 5" stroke-linecap="round"/><circle cx="32" cy="32" r="22" stroke-width="2"/><path d="M20 30 Q32 20 44 30 Z" stroke-width="2.2" stroke-linejoin="round"/><path d="M18 32 H46 Q44 44 32 45 Q20 44 18 32 Z" stroke-width="2.2" stroke-linejoin="round" fill="currentColor" fill-opacity=".25"/><path d="M38 17 q-3 -3 0 -6" stroke-width="1.8" stroke-linecap="round"/>',
  '<ellipse cx="32" cy="32" rx="26" ry="28" stroke-width="2.6"/><path d="M32 10 v8" stroke-width="2"/><rect x="25" y="17" width="14" height="4" rx="1.5" fill="currentColor" stroke="none"/><ellipse cx="32" cy="32" rx="13" ry="11" stroke-width="2.4" fill="currentColor" fill-opacity=".28"/><ellipse cx="32" cy="32" rx="5" ry="11" stroke-width="1.6"/><rect x="26" y="43" width="12" height="3.5" rx="1.4" fill="currentColor" stroke="none"/><path d="M32 47 v7 M29 48 v5 M35 48 v5" stroke-width="1.5" stroke-linecap="round"/>',
  '<rect x="6" y="16" width="52" height="32" rx="7" stroke-width="2.6"/><path d="M42 16 v32" stroke-width="2" stroke-dasharray="2 3.5"/><path d="M14 26 h20 M14 33 h14" stroke-width="2.4" stroke-linecap="round"/><circle cx="50" cy="32" r="3.2" fill="currentColor" stroke="none"/>',
];

// Blank paper only: never over text, links, controls or drawings
const NOT_BLANK = "p, h1, h2, h3, li, label, a, button, input, form, svg, [data-nostamp]";
const CURSOR_CLASS = "ppg-stamp-cursor";
const MAX_IMPRESSIONS = 8;

function blankPaperAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const paper = target.closest<HTMLElement>("[data-paper]");
  if (!paper || target.closest(NOT_BLANK)) return null;
  return paper;
}

/**
 * The signature interaction: on a mouse the pointer becomes a small rubber stamp that presses an
 * ink motif wherever the visitor clicks blank paper; on touch a clean tap does the same (a scroll
 * never stamps). Impressions fade after a few seconds and at most eight stay on the page.
 */
export function PointerStamp() {
  const toolRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<SVGSVGElement>(null);
  const faceRef = useRef<SVGRectElement>(null);

  useEffect(() => {
    const tool = toolRef.current;
    const body = bodyRef.current;
    const face = faceRef.current;
    if (!tool || !body || !face) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };

    let pressed = 0;
    const live: HTMLElement[] = [];
    const setFace = () => face.setAttribute("fill", INKS[pressed % INKS.length]);

    const stampAt = (paper: HTMLElement, x: number, y: number) => {
      const layer = paper.querySelector<HTMLElement>("[data-imps]");
      if (!layer) return;
      const r = paper.getBoundingClientRect();
      const rot = (Math.random() * 30 - 15).toFixed(1);
      const imp = document.createElement("div");
      imp.className = s.imp;
      imp.style.left = `${x - r.left}px`;
      imp.style.top = `${y - r.top}px`;
      imp.style.setProperty("--r", `rotate(${rot}deg)`);
      imp.style.transform = `rotate(${rot}deg)`;
      imp.style.color = INKS[pressed % INKS.length];
      imp.innerHTML = `<svg viewBox="0 0 64 64"><g filter="${INK_FINE}" fill="none" stroke="currentColor">${MOTIFS[pressed % MOTIFS.length]}</g></svg>`;
      layer.appendChild(imp);
      live.push(imp);
      while (live.length > MAX_IMPRESSIONS) live.shift()?.remove();
      later(() => {
        imp.classList.add(s.fade);
        later(() => {
          imp.remove();
          const i = live.indexOf(imp);
          if (i > -1) live.splice(i, 1);
        }, 1250);
      }, 6000);
      pressed++;
      setFace();
    };

    // Pointer stamp: eases toward the mouse and leans into the motion
    const st = { x: -100, y: -100, tx: -100, ty: -100, tilt: 0, seen: false };
    let raf = 0;
    const frame = () => {
      st.x += (st.tx - st.x) * 0.28;
      st.y += (st.ty - st.y) * 0.28;
      const vx = st.tx - st.x;
      st.tilt += (Math.max(-22, Math.min(22, vx * 0.55)) - st.tilt) * 0.18;
      tool.style.transform = `translate3d(${st.x.toFixed(1)}px,${st.y.toFixed(1)}px,0) rotate(${st.tilt.toFixed(2)}deg)`;
      const moving = Math.abs(vx) > 0.15 || Math.abs(st.ty - st.y) > 0.15 || Math.abs(st.tilt) > 0.1;
      raf = moving && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const kick = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };

    const useCursor = fine && !reduce;
    if (useCursor) {
      document.documentElement.classList.add(CURSOR_CLASS);
      setFace();
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      st.tx = e.clientX;
      st.ty = e.clientY;
      if (!st.seen) {
        st.x = st.tx;
        st.y = st.ty;
        st.seen = true;
      }
      tool.classList.toggle(s.toolOn, Boolean(blankPaperAt(e.target)));
      kick();
    };
    const hideTool = () => tool.classList.remove(s.toolOn);

    // Mouse stamps on press; touch and pen stamp on a clean tap
    let tapStart: { paper: HTMLElement; x: number; y: number; t: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const paper = blankPaperAt(e.target);
      if (!paper) {
        tapStart = null;
        return;
      }
      if (e.pointerType === "mouse") {
        if (useCursor) {
          body.classList.remove(s.press);
          void body.getBoundingClientRect();
          body.classList.add(s.press);
          const { clientX, clientY } = e;
          later(() => stampAt(paper, clientX, clientY), 95);
        } else {
          stampAt(paper, e.clientX, e.clientY);
        }
      } else {
        tapStart = { paper, x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
      }
    };
    const onUp = (e: PointerEvent) => {
      const t = tapStart;
      tapStart = null;
      if (!t || t.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10 || performance.now() - t.t > 600) return;
      stampAt(t.paper, e.clientX, e.clientY);
    };
    const onCancel = () => {
      tapStart = null;
    };
    const onVisibility = () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else kick();
    };

    if (useCursor) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerleave", hideTool);
      // The site layout scrolls inside <main>, so catch scroll from any element (capture phase)
      document.addEventListener("scroll", hideTool, { capture: true, passive: true });
    }
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onCancel, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.documentElement.classList.remove(CURSOR_CLASS);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", hideTool);
      document.removeEventListener("scroll", hideTool, { capture: true });
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      document.removeEventListener("visibilitychange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      live.forEach((el) => el.remove());
    };
  }, []);

  return (
    <div ref={toolRef} className={s.tool} aria-hidden="true">
      <svg ref={bodyRef} className={s.toolBody} viewBox="0 0 48 66">
        <ellipse cx="24" cy="62" rx="15" ry="3" fill="rgba(58,53,50,.18)" />
        <HandStamp faceFill={INKS[0]} faceRef={faceRef} />
      </svg>
    </div>
  );
}
