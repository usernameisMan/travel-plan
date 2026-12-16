"use client";

import dynamic from "next/dynamic";
import type mapboxgl from "mapbox-gl";

// mapbox-gl is ~415 KB gzipped. Read-only pages load it on demand through this module
// so their text, controls and data requests do not wait for it.
// Import types with `import type`; a value import would pull the library back into the page.

type MapboxLib = typeof mapboxgl;

let mapboxLib: MapboxLib | null = null;

const loadMap = async () => {
  const [mapModule, libModule] = await Promise.all([import("./index"), import("mapbox-gl")]);
  mapboxLib = libModule.default;
  return mapModule.default;
};

const loadNavigator = () => import("../InAppNavigator").then((mod) => mod.InAppNavigator);

/** The loaded library. Always set once a map created by LazyMapboxMap exists. */
export const getMapboxLib = (): MapboxLib | null => mapboxLib;

/** Start the download while page data is still loading, so the two run in parallel. */
export const preloadMap = () => {
  loadMap()
    .then(loadNavigator)
    .catch(() => {
      // Rendering LazyMapboxMap requests the chunk again
    });
};

export const LazyMapboxMap = dynamic(loadMap, {
  loading: () => <div className="w-full h-full bg-[#eceaf1] animate-pulse" aria-hidden="true" />,
});

export const LazyInAppNavigator = dynamic(loadNavigator);
