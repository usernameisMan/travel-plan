export const CARD_WIDTH = 356;
const MARGIN = 12;
// Room for the pin, which stands on its coordinates, and for the card's arrow
const GAP_ABOVE = 62;
const GAP_BELOW = 34;
const GAP_BESIDE = 32;

export interface CardPosition {
  /** Top left corner inside the map, in pixels */
  left: number;
  top: number;
  /** Where the arrow points, measured from the middle of the card */
  caretOffset: number;
  side: "above" | "below" | "beside";
  maxHeight: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** Places a stop's card next to its pin so that the whole card stays inside the map. */
export function placeCard(
  pin: { x: number; y: number },
  map: { width: number; height: number },
  cardHeight: number
): CardPosition {
  const maxHeight = Math.max(0, map.height - MARGIN * 2);
  const height = Math.min(cardHeight, maxHeight);
  const maxLeft = Math.max(MARGIN, map.width - CARD_WIDTH - MARGIN);
  const maxTop = Math.max(MARGIN, map.height - height - MARGIN);

  const left = clamp(pin.x - CARD_WIDTH / 2, MARGIN, maxLeft);
  const halfWidth = CARD_WIDTH / 2;
  const caretOffset = clamp(pin.x - (left + halfWidth), -halfWidth + 24, halfWidth - 24);

  const aboveTop = pin.y - GAP_ABOVE - height;
  if (aboveTop >= MARGIN) {
    return { left, top: Math.min(aboveTop, maxTop), caretOffset, side: "above", maxHeight };
  }
  const belowTop = pin.y + GAP_BELOW;
  if (belowTop <= maxTop) {
    return { left, top: Math.max(belowTop, MARGIN), caretOffset, side: "below", maxHeight };
  }

  // Too tall for either side of the pin: stand next to it
  const right = pin.x + GAP_BESIDE;
  return {
    left: clamp(right <= maxLeft ? right : pin.x - GAP_BESIDE - CARD_WIDTH, MARGIN, maxLeft),
    top: clamp(pin.y - height / 2, MARGIN, maxTop),
    caretOffset: 0,
    side: "beside",
    maxHeight,
  };
}
