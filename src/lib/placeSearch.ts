import { http } from "@/lib/http";
import { DEFAULT_PLACE_TYPE, placeTypeFromGaodeTypecode } from "@/lib/placeTypes";

export interface PlaceSearchResult {
  id: string;
  name: string;
  /** Shown under the name to tell places apart; never copied into the creator's text */
  address: string;
  /** Place Type key the new place starts with */
  placeType: string;
  lng: number;
  lat: number;
}

/** Rough mainland China box; same idea as the backend's outOfChina */
export function isInChina(lng: number, lat: number): boolean {
  return lng >= 72.004 && lng <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
}

async function searchGaode(query: string, center?: { lng: number; lat: number }): Promise<PlaceSearchResult[]> {
  const params = new URLSearchParams({ keywords: query });
  if (center) {
    params.set("lng", center.lng.toFixed(5));
    params.set("lat", center.lat.toFixed(5));
  }
  const res = await http.get<{
    data: { id: string; name: string; address: string; typecode: string; lng: number; lat: number }[];
  }>(`/api/places/search?${params.toString()}`);
  return (res.data || []).map((p) => ({
    id: `amap-${p.id}`,
    name: p.name,
    address: p.address,
    placeType: placeTypeFromGaodeTypecode(p.typecode),
    lng: p.lng,
    lat: p.lat,
  }));
}

async function searchMapbox(
  query: string,
  language: string,
  center?: { lng: number; lat: number }
): Promise<PlaceSearchResult[]> {
  const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return [];
  const proximity = center ? `&proximity=${center.lng},${center.lat}` : "";
  const lang = language === "zh" ? "zh-Hans" : "en";
  const res = await fetch(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${token}&limit=6&language=${lang}${proximity}`
  );
  const data = await res.json();
  return (data.features || []).map((f: any) => ({
    id: f.id,
    name: f.text,
    address: f.place_name,
    placeType: DEFAULT_PLACE_TYPE,
    lng: f.center[0],
    lat: f.center[1],
  }));
}

/**
 * Place search for the editor. Chinese UI or a map view inside China uses Gaode (via our backend),
 * which knows Chinese POIs by name; elsewhere, or if Gaode fails or finds nothing, Mapbox.
 */
export async function searchPlaces(
  query: string,
  language: string,
  center?: { lng: number; lat: number }
): Promise<PlaceSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const viewInChina = center ? isInChina(center.lng, center.lat) : false;
  if (language === "zh" || viewInChina) {
    try {
      // A view outside China only biases Gaode wrongly; send the center only when it helps
      const results = await searchGaode(q, viewInChina ? center : undefined);
      if (results.length > 0) return results;
    } catch (err) {
      console.warn("Gaode place search unavailable, using Mapbox:", err);
    }
  }
  return searchMapbox(q, language, center);
}
