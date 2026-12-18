import { dayColor } from "@/lib/dayColors";

const STYLE = "https://api.mapbox.com/styles/v1/mapbox/streets-v12/static";
// Day 1's deep peach: the cover pins stay readable on the streets base map
const PIN_HEX = dayColor(0).replace("#", "");

/**
 * Static Mapbox cover for route cards. Pins are the first day's deep ink, like the map's first day.
 * Locked routes never draw pins: only a coarse city backdrop.
 */
export function getStaticMapCoverUrl(
  coords?: Array<[number, number]>,
  options: { locked?: boolean; coarseCenter?: [number, number] | null; padding?: number } = {}
): string | null {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  if (options.locked) {
    const c = options.coarseCenter;
    if (!c) return null;
    return `${STYLE}/${c[0].toFixed(1)},${c[1].toFixed(1)},10,0/600x260@2x?access_token=${token}`;
  }
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const valid = coords.slice(0, 8);
  const pins = valid
    .map(([lng, lat], idx) => `pin-s-${idx + 1}+${PIN_HEX}(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  const viewport = valid.length === 1 ? `${valid[0][0].toFixed(5)},${valid[0][1].toFixed(5)},12,0` : "auto";
  const padding = valid.length > 1 ? `&padding=${options.padding ?? 44}` : "";
  return `${STYLE}/${pins}/${viewport}/600x260@2x?access_token=${token}${padding}`;
}
