import { PLACE_TYPES, getPlaceTypeLabel } from "@/lib/placeTypes";

/** Place Types in the shape older callers expect; the source of truth is src/lib/placeTypes.ts */
export const markers = PLACE_TYPES.map((t) => ({ name: t.name, zhName: t.zhName, fileName: t.key }));

export function getMarkerLabel(fileName: string, language: string): string {
  return getPlaceTypeLabel(fileName, language);
}
