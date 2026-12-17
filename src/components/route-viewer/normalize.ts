import { normalizePlaceType } from "@/lib/placeTypes";
import type { ViewerDay, ViewerStop } from "./types";

/**
 * Turns the itinerary of any route API (packets, shared links, marketplace) into viewer days.
 * Stops without usable coordinates are dropped: the map and navigation need them.
 */
export function normalizeDays(itineraryDays: unknown): ViewerDay[] {
  if (!Array.isArray(itineraryDays)) return [];
  return itineraryDays.map((item: any, dayIdx: number) => {
    const stops: ViewerStop[] = [];
    (Array.isArray(item?.markers) ? item.markers : []).forEach((m: any, idx: number) => {
      if (m?.locked) return;
      const lng = parseFloat(String(m?.lng ?? m?.location?.lng ?? ""));
      const lat = parseFloat(String(m?.lat ?? m?.location?.lat ?? ""));
      if (Number.isNaN(lng) || Number.isNaN(lat) || (lng === 0 && lat === 0)) return;
      stops.push({
        id: String(m.id ?? `${dayIdx}-${idx}`),
        title: m.title || m.name || "",
        description: m.description || "",
        type: normalizePlaceType(m.type),
        lng,
        lat,
      });
    });
    return {
      id: item?.id != null ? String(item.id) : undefined,
      name: String(item?.name || item?.dayText || ""),
      description: item?.description || "",
      stops,
    };
  });
}

/** Text the starting travel mode is guessed from: the route's own words and each day's notes */
export function routeText(name?: string, description?: string, days: ViewerDay[] = []): string {
  return [name || "", description || "", ...days.map((d) => d.description || "")].join(" ");
}
