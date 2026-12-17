import type mapboxgl from "mapbox-gl";
import type { ExpressionSpecification } from "mapbox-gl";

/**
 * Show base-map labels in the UI language. Mapbox classic styles (streets-v12, satellite-streets)
 * carry name_zh-Hans / name_en on each feature; label layers default to a mix of local and English
 * names, which reads like a foreign tool. Rewrites every symbol layer whose label uses a name field.
 * Call after each style load: setStyle() resets the layers.
 */
export function localizeMapLabels(map: mapboxgl.Map, language: string) {
  const style = map.getStyle?.();
  if (!style?.layers) return;
  const field = language === "zh" ? "name_zh-Hans" : "name_en";
  const label: ExpressionSpecification = ["coalesce", ["get", field], ["get", "name"]];
  for (const layer of style.layers) {
    if (layer.type !== "symbol") continue;
    const textField = (layer.layout as Record<string, unknown> | undefined)?.["text-field"];
    if (!textField) continue;
    const raw = JSON.stringify(textField);
    // Only place and road names; leave route numbers, house numbers and shields alone
    if (!/"name(_[a-zA-Z-]+)?"/.test(raw)) continue;
    try {
      map.setLayoutProperty(layer.id, "text-field", label);
    } catch {}
  }
}

const LAST_VIEW_KEY = "planpingo:editor:last-view";

/** Where the editor map opens when there is no location: the last view, else all of China */
export function getInitialEditorView(): { center: [number, number]; zoom: number } {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LAST_VIEW_KEY) || "null");
    if (saved && Number.isFinite(saved.lng) && Number.isFinite(saved.lat) && Number.isFinite(saved.zoom)) {
      return { center: [saved.lng, saved.lat], zoom: saved.zoom };
    }
  } catch {}
  return { center: [104.2, 35.9], zoom: 3.4 };
}

export function saveEditorView(map: mapboxgl.Map) {
  try {
    const c = map.getCenter();
    window.localStorage.setItem(
      LAST_VIEW_KEY,
      JSON.stringify({ lng: Number(c.lng.toFixed(4)), lat: Number(c.lat.toFixed(4)), zoom: Number(map.getZoom().toFixed(2)) })
    );
  } catch {}
}
