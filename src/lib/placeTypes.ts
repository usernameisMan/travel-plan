/**
 * Place Types: the fixed list of categories a pinned place belongs to, and how each one's marker looks.
 * Glyphs are Lucide icons (ISC license, https://lucide.dev), inlined so markers built with DOM APIs can use them.
 * Keys are stored in the database: never rename or remove one.
 */

export interface PlaceType {
  key: string;
  name: string;
  zhName: string;
  color: string;
  /** Inner SVG elements of a 24x24 Lucide icon */
  glyph: string;
}

export const DEFAULT_PLACE_TYPE = "star";

// Display order: the six types creators use most come first (keys stay as stored)
export const PLACE_TYPES: PlaceType[] = [
  {
    key: "studio",
    name: "Scenic Spot",
    zhName: "热门景点",
    color: "#EF6A4C",
    glyph: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  },
  {
    key: "restaurant",
    name: "Restaurant",
    zhName: "美食餐厅",
    color: "#E8890C",
    glyph: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  },
  {
    key: "town-hall",
    name: "Camping/Hotel",
    zhName: "酒店住宿",
    color: "#7C5CD6",
    glyph: '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/>',
  },
  {
    key: "forest",
    name: "Natural Scenery",
    zhName: "自然风光",
    color: "#3F9C5E",
    glyph: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  },
  {
    key: "shopping",
    name: "Shopping",
    zhName: "购物商圈",
    color: "#B65FCF",
    glyph: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  },
  {
    key: "bus-stop",
    name: "Bus Stop",
    zhName: "交通站点",
    color: "#2BA39A",
    glyph: '<path d="M4 6 2 7"/><path d="M10 6h4"/><path d="m22 7-2-1"/><rect width="16" height="16" x="4" y="3" rx="2"/><path d="M4 11h16"/><path d="M8 15h.01"/><path d="M16 15h.01"/><path d="M6 19v2"/><path d="M18 21v-2"/>',
  },
  {
    key: "favorite",
    name: "Favorite",
    zhName: "心愿收藏",
    color: "#E4587F",
    glyph: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  },
  {
    key: "star",
    name: "Normal Marker",
    zhName: "普通地点",
    color: "#64748B",
    glyph: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  },
  {
    key: "airport",
    name: "Airport",
    zhName: "机场",
    color: "#3D86E0",
    glyph: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  },
  {
    key: "harbor",
    name: "Harbor",
    zhName: "港口码头",
    color: "#1A8FB0",
    glyph: '<path d="M12 22V8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/><circle cx="12" cy="5" r="3"/>',
  },
  {
    key: "parking",
    name: "Parking",
    zhName: "停车场",
    color: "#4B6584",
    glyph: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
  },
  {
    key: "gas-station",
    name: "Gas Station",
    zhName: "加油站",
    color: "#8C6D52",
    glyph: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  },
  {
    key: "hospital",
    name: "Hospital",
    zhName: "医疗应急",
    color: "#DD4343",
    glyph: '<path d="M11 2a2 2 0 0 0-2 2v5H4a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2h5v5c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2v-5h5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-5V4a2 2 0 0 0-2-2h-2z"/>',
  },
];

/** How many leading PLACE_TYPES the type picker shows as the common group */
export const COMMON_PLACE_TYPE_COUNT = 6;

const RECENT_TYPES_KEY = "planpingo:recent-place-types";
const MAX_RECENT_TYPES = 3;

/** Place Types this device picked lately, newest first; the picker lifts them out of the folded group */
export function readRecentPlaceTypes(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_TYPES_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((key): key is string => typeof key === "string" && BY_KEY.has(key)) : [];
  } catch {
    return [];
  }
}

export function recordRecentPlaceType(key: string) {
  if (!BY_KEY.has(key)) return;
  try {
    const next = [key, ...readRecentPlaceTypes().filter((k) => k !== key)].slice(0, MAX_RECENT_TYPES);
    window.localStorage.setItem(RECENT_TYPES_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the picker just keeps its default order
  }
}

/** Place Type aliases from other vocabularies, such as the AI planner's place types */
const PLACE_TYPE_ALIASES: Record<string, string> = {
  scenic: "studio",
  restaurant: "restaurant",
  hotel: "town-hall",
  shopping: "shopping",
  transport: "bus-stop",
  nature: "forest",
};

const BY_KEY = new Map(PLACE_TYPES.map((t) => [t.key, t]));

/** Any stored or AI-provided value to a known Place Type key; empty or unknown values become the default */
export function normalizePlaceType(raw?: string | null): string {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (BY_KEY.has(value)) return value;
  return PLACE_TYPE_ALIASES[value] || DEFAULT_PLACE_TYPE;
}

export function getPlaceType(raw?: string | null): PlaceType {
  return BY_KEY.get(normalizePlaceType(raw))!;
}

export function getPlaceTypeLabel(raw: string | null | undefined, language: string): string {
  const type = getPlaceType(raw);
  return language === "zh" ? type.zhName : type.name;
}

// Teardrop pin drawn in a 40x52 frame, scaled to fill a square 48x48 viewBox so it drops into the old square icon slots
const PIN_PATH =
  "M20 2.5C11.4 2.5 4.5 9.3 4.5 17.8c0 6 3.5 10.4 8.2 15.1l5.4 5.4a2.7 2.7 0 0 0 3.8 0l5.4-5.4c4.7-4.7 8.2-9.1 8.2-15.1C35.5 9.3 28.6 2.5 20 2.5z";

/** Marker SVG markup for a Place Type. Built only from constants, so it is safe to assign to innerHTML. */
export function markerSvg(raw: string | null | undefined, size: number): string {
  const type = getPlaceType(raw);
  return (
    `<svg class="place-type-pin" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">` +
    `<g transform="translate(0.4 0) scale(1.18)">` +
    `<path d="${PIN_PATH}" fill="${type.color}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<g transform="translate(10.5 8.3) scale(0.79)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${type.glyph}</g>` +
    `</g></svg>`
  );
}

/** A DOM element holding the marker SVG, for map markers built with DOM APIs */
export function createMarkerIconElement(raw: string | null | undefined, size: number, label?: string): HTMLElement {
  const el = document.createElement("span");
  el.style.display = "block";
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.pointerEvents = "none";
  el.innerHTML = markerSvg(raw, size);
  if (label) {
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
  }
  return el;
}

/** CSS cursor value showing the marker while a Place Type is being placed; the hotspot is the pin's tip */
export function markerCursor(raw: string | null | undefined): string {
  const size = 32;
  const svg = markerSvg(raw, size).replace(' class="place-type-pin"', "");
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${size / 2} ${size - 2}, crosshair`;
}

/**
 * Gaode (Amap) POI type code to a Place Type, so a searched place starts with the right type.
 * Codes: https://lbs.amap.com/api/webservice/download (POI 分类编码). Unknown codes fall back to the default.
 */
export function placeTypeFromGaodeTypecode(typecode?: string | null): string {
  const code = (typecode || "").split("|")[0];
  if (code.startsWith("0101")) return "gas-station";
  if (code.startsWith("05")) return "restaurant";
  if (code.startsWith("06")) return "shopping";
  if (code.startsWith("09")) return "hospital";
  if (code.startsWith("10")) return "town-hall";
  if (code.startsWith("1101")) return "forest"; // parks and squares
  if (code.startsWith("11") || code.startsWith("14") || code.startsWith("08")) return "studio";
  if (code.startsWith("1501")) return "airport";
  if (code.startsWith("1503")) return "harbor";
  if (code.startsWith("1509")) return "parking";
  if (code.startsWith("15")) return "bus-stop";
  return DEFAULT_PLACE_TYPE;
}
