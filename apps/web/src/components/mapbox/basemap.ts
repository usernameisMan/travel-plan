import type mapboxgl from "mapbox-gl";

/*
 * Tints Mapbox's own Streets / Outdoors styles towards the journal world (DESIGN.md "地图"): paper land,
 * mint parks and water, quiet roads and faded points of interest, so the ink-pad stamps and route lines
 * carry the colour. No custom Mapbox Studio style: the stock layers are repainted after every style load.
 * Every layer is optional (styles change between versions): a missing layer or property is skipped.
 * Satellite imagery is left as it is.
 */

const LAND = "#F7F3EA";
const PARK = "#D6EBDD";
const WATER = "#BFDDD6";
const BUILDING = "#EBE4D8";
const ROAD_MAJOR = "#FBEBC7";
const ROAD_MINOR = "#FFFDF9";
const ROAD_CASE = "#DCD3C4";

const GREEN_CLASSES = ["park", "grass", "wood", "scrub", "pitch", "golf_course", "cemetery", "national_park", "agriculture"];

function paint(map: mapboxgl.Map, layerId: string, property: string, value: unknown) {
  try {
    map.setPaintProperty(layerId, property as any, value as any);
  } catch {
    // The layer has no such property in this style version
  }
}

/** True for the satellite style, whose imagery is a raster layer */
function isSatellite(layers: Array<{ type: string }>) {
  return layers.some((layer) => layer.type === "raster");
}

/** Call after each style load; it is cheap and safe to call more than once */
export function tuneBasemap(map: mapboxgl.Map | null) {
  if (!map) return;
  let layers: Array<{ id: string; type: string; "source-layer"?: string }> = [];
  try {
    layers = (map.getStyle()?.layers as any[]) || [];
  } catch {
    return;
  }
  if (layers.length === 0 || isSatellite(layers)) return;

  layers.forEach((layer) => {
    const { id, type } = layer;
    const source = layer["source-layer"] || "";

    if (type === "background") {
      paint(map, id, "background-color", LAND);
      return;
    }

    if (type === "fill") {
      if (source === "water" || id === "water" || id.startsWith("water-")) {
        paint(map, id, "fill-color", WATER);
      } else if (id.startsWith("national-park") || id.startsWith("landuse") || id.startsWith("landcover")) {
        // Green areas turn mint; the other land uses melt into the paper
        paint(map, id, "fill-color", ["match", ["get", "class"], GREEN_CLASSES, PARK, LAND]);
      } else if (id.startsWith("building")) {
        paint(map, id, "fill-color", BUILDING);
      }
      return;
    }

    if (type === "line") {
      if (source === "waterway" || id.startsWith("waterway")) {
        paint(map, id, "line-color", WATER);
      } else if (id.startsWith("road-") || id.startsWith("bridge-") || id.startsWith("tunnel-")) {
        if (id.endsWith("-case") || id.includes("-case-")) {
          paint(map, id, "line-color", ROAD_CASE);
        } else if (id.startsWith("road-simple")) {
          // Low zooms draw every road class in this one layer
          paint(map, id, "line-color", ["match", ["get", "class"], ["motorway", "trunk", "primary"], ROAD_MAJOR, ROAD_MINOR]);
        } else if (/motorway|trunk|primary/.test(id)) {
          paint(map, id, "line-color", ROAD_MAJOR);
        } else if (/secondary|tertiary|street|minor/.test(id)) {
          paint(map, id, "line-color", ROAD_MINOR);
        }
      }
      return;
    }

    if (type === "symbol" && (id.startsWith("poi-label") || id.startsWith("transit-label"))) {
      // Points of interest step back behind the route's own stamps
      paint(map, id, "text-opacity", 0.55);
      paint(map, id, "icon-opacity", 0.45);
    }
  });
}
