/** Filter ids shared by every stamp drawn in the journal world */
export const INK = "url(#ppg-ink)";
export const INK_FINE = "url(#ppg-ink2)";
export const ARC_TOP = "#ppg-arc-top";

/**
 * Shared SVG filters: carved-rubber edges (a slight displacement) and missed ink spots (a grain
 * mask), plus the arc round stamps write their names along. Render once per page, before any stamp.
 * Filters are costly: apply them to a handful of static stamps, never to every map marker.
 */
export function InkDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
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
export function PinMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" aria-hidden="true" className={className}>
      <circle cx="15" cy="15" r="13" fill="none" stroke="#F2836B" strokeWidth="2.6" />
      <path d="M15 7.5c-3.2 0-5.6 2.4-5.6 5.4 0 4 5.6 9.4 5.6 9.4s5.6-5.4 5.6-9.4c0-3-2.4-5.4-5.6-5.4z" fill="#F2836B" />
      <circle cx="15" cy="13" r="2" fill="#FFFDF9" />
    </svg>
  );
}
