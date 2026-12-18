/** brand-600 in src/app/globals.css, for places that cannot read CSS variables, such as map layers */
export const BRAND_HEX = "#0465A0";

/**
 * One color per itinerary day, shared by the editor and every page that shows a trip.
 * Numbers and labels on top are white, so each color keeps at least 4.5:1 contrast with white.
 */
export const DAY_COLORS = [
  BRAND_HEX, // blue
  "#7C3AED", // violet
  "#047857", // emerald
  "#B45309", // amber
  "#DC2626", // red
  "#DB2777", // pink
  "#4338CA", // indigo
  "#475569", // slate
];
