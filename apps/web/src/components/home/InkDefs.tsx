import type { Ref } from "react";
import s from "./home.module.css";

/** Filter ids shared by every stamp on the homepage */
export const INK = "url(#ppg-ink)";
export const INK_FINE = "url(#ppg-ink2)";
export const ARC_TOP = "#ppg-arc-top";

/**
 * Shared SVG filters: carved-rubber edges (a slight displacement) and missed ink spots (a grain
 * mask), plus the arc the round stamps write their names along. Rendered once per page.
 */
export function InkDefs() {
  return (
    <svg className={s.defs} aria-hidden="true" focusable="false">
      <defs>
        <filter id="ppg-ink" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={2} seed={4} result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale={2.2} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves={2} seed={9} result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -6 0 0 0 4.75" result="spots" />
          <feComposite in="d" in2="spots" operator="in" />
        </filter>
        <filter id="ppg-ink2" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves={2} seed={11} result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale={1.8} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves={2} seed={2} result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -6 0 0 0 4.8" result="spots" />
          <feComposite in="d" in2="spots" operator="in" />
        </filter>
        <path id="ppg-arc-top" d="M 34 82 A 46 46 0 0 1 126 82" />
      </defs>
    </svg>
  );
}

/** The wordmark's pin-in-a-ring, drawn in peach ink */
export function PinMark() {
  return (
    <svg viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="13" fill="none" stroke="#F2836B" strokeWidth="2.6" />
      <path d="M15 7.5c-3.2 0-5.6 2.4-5.6 5.4 0 4 5.6 9.4 5.6 9.4s5.6-5.4 5.6-9.4c0-3-2.4-5.4-5.6-5.4z" fill="#F2836B" />
      <circle cx="15" cy="13" r="2" fill="#FFFDF9" />
    </svg>
  );
}

/** The hand-held stamp: used for the pointer and for the one that walks the selling steps */
export function HandStamp({ faceFill, faceRef }: { faceFill: string; faceRef?: Ref<SVGRectElement> }) {
  return (
    <>
      <circle cx="24" cy="11" r="8.5" fill="#E9C08E" stroke="#3A3532" strokeWidth="2" />
      <rect x="19" y="18" width="10" height="11" rx="2.5" fill="#E9C08E" stroke="#3A3532" strokeWidth="2" />
      <rect x="7" y="29" width="34" height="19" rx="5" fill="#F2D3A8" stroke="#3A3532" strokeWidth="2" />
      <path d="M13 35h14M13 40h9" stroke="#3A3532" strokeWidth="1.4" strokeLinecap="round" opacity=".4" />
      <rect ref={faceRef} x="9" y="48" width="30" height="8" rx="2" fill={faceFill} stroke="#3A3532" strokeWidth="1.8" />
    </>
  );
}
