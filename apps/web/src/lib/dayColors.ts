/**
 * Day colours for map layers and badges, which cannot read CSS variables. They follow the journal
 * world's ink pads (DESIGN.md "地图"): day 1 peach, day 2 mint, day 3 sky, day 4 butter, then
 * wisteria, ochre, rose and grey ink, and round again.
 */

/**
 * The deep shade of each day's ink. Numbers and labels on top are white or paper, so each one keeps at
 * least 4.5:1 contrast with white. Use it for badges, tabs and anything that carries text.
 */
export const DAY_COLORS = [
  "#B4452E", // peach deep (--j-peach-deep)
  "#2A7D66", // mint deep (--j-mint-deep)
  "#356FA6", // sky deep (--j-sky-deep)
  "#8A6212", // butter deep
  "#6B52A3", // wisteria deep
  "#8E5524", // ochre deep
  "#A6466B", // rose deep
  "#5A524D", // grey ink (--j-ink-soft)
];

/**
 * The bright ink of each day, same order as DAY_COLORS. Only for route lines drawn over an ink casing:
 * never put text on it (The Ink Pad Rule).
 */
export const DAY_INKS = [
  "#F2836B", // peach (--j-peach)
  "#3FAF8F", // mint (--j-mint)
  "#5B9BD5", // sky (--j-sky)
  "#E5A82E", // butter
  "#9B84C9", // wisteria
  "#C98A4B", // ochre
  "#E58FAE", // rose
  "#8C8580", // grey ink
];

/** Warm ink (--j-ink) for outlines and casings on the map */
export const MAP_INK = "#3A3532";
/** Paper (--j-paper) for faces, labels and text on deep colours */
export const MAP_PAPER = "#FFFDF9";

export const dayColor = (dayIndex: number) => DAY_COLORS[((dayIndex % DAY_COLORS.length) + DAY_COLORS.length) % DAY_COLORS.length];
export const dayInk = (dayIndex: number) => DAY_INKS[((dayIndex % DAY_INKS.length) + DAY_INKS.length) % DAY_INKS.length];

/**
 * The site's accent for places that cannot read CSS variables (static map pins, default accents):
 * peach deep, the first day's colour. The name is kept from the old brand colour so callers keep working.
 */
export const BRAND_HEX = DAY_COLORS[0];
