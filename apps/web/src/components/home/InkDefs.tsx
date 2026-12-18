import type { Ref } from "react";

// The ink filters and the pin mark are shared with every migrated page
export { INK, INK_FINE, ARC_TOP, InkDefs, PinMark } from "@/components/journal/InkDefs";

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
