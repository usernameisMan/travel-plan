/**
 * Name and address of the place nearest a point, for pre-filling a place dropped on the map or a quick pin.
 * Uses Mapbox reverse geocoding (the backend has no Gaode reverse-geocoding endpoint yet): the nearest
 * point of interest first, then the address or area name.
 */
export interface ReverseGeocodeResult {
  /** Short name to suggest as the place title; empty when nothing useful was found */
  name: string;
  /** Full address, kept apart from the creator's own text */
  address: string;
}

const EMPTY: ReverseGeocodeResult = { name: "", address: "" };

async function lookup(lng: number, lat: number, language: string, types: string | null): Promise<ReverseGeocodeResult | null> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  const lang = language === "zh" ? "zh-Hans" : "en";
  const typeParam = types ? `&types=${types}` : "";
  const resp = await fetch(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?limit=1&language=${lang}${typeParam}&access_token=${token}`
  );
  if (!resp.ok) return null;
  const data = await resp.json();
  const feature = data?.features?.[0];
  if (!feature) return null;
  return {
    name: typeof feature.text === "string" ? feature.text : "",
    address: typeof feature.place_name === "string" ? feature.place_name : "",
  };
}

export async function reverseGeocode(lng: number, lat: number, language: string): Promise<ReverseGeocodeResult> {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return EMPTY;
  try {
    return (
      (await lookup(lng, lat, language, "poi")) ||
      (await lookup(lng, lat, language, "address,neighborhood,locality,place")) ||
      EMPTY
    );
  } catch {
    return EMPTY;
  }
}
