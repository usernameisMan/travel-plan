"use client";

import React, { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import ToolsMenu from "./toolsMenu";
import { cn } from "@/lib/utils";
import { useMapStore } from "@/app/store/mapStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { getMarkerLabel } from "@/constant";
import { markerCursor } from "@/lib/placeTypes";
import { searchPlaces, type PlaceSearchResult } from "@/lib/placeSearch";
import { getInitialEditorView, localizeMapLabels, saveEditorView } from "@/lib/mapLanguage";
import { OPEN_ADD_MENU_EVENT } from "./events";
import { tuneBasemap } from "./basemap";
import { toast } from "@/components/ui/toaster";
import { Plus, Layers, Search, X, HelpCircle, MapPin, LocateFixed, Check } from "lucide-react";

/** Floating map controls are stationery on the map: paper, a 1.5px ink outline and a soft lift (DESIGN.md "地图") */
const MAP_CONTROL =
  "bg-paper border-[1.5px] border-ink text-ink shadow-card transition-colors duration-200 hover:bg-butter/20 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

const MAP_STYLES = [
  { id: "streets", labelEn: "Streets", labelZh: "标准", url: "mapbox://styles/mapbox/streets-v12" },
  { id: "outdoors", labelEn: "Outdoors", labelZh: "地形", url: "mapbox://styles/mapbox/outdoors-v12" },
  { id: "satellite", labelEn: "Satellite", labelZh: "卫星", url: "mapbox://styles/mapbox/satellite-streets-v12" },
];

interface Props {
  className?: string;
  onAddOneMarker: (fileName: string, lng: string, lat: string) => void;
  onLoadMap: () => void;
  openCreateMarkerDialog: any;
  createMarkerDialogIsOpen: boolean;
  readOnly?: boolean; // 只读模式，禁用添加 markers 功能
  autoGeolocate?: boolean; // 是否在加载后自动定位到当前位置（已有行程时应为 false）
  onSelectSearchPlace?: (place: { title: string; lng: number; lat: number; placeType: string }) => void;
  /** Editor: shown first in the top bar (the phone's way back out of the editor) */
  leadingControl?: React.ReactNode;
  /** Editor: the route has at least one place, so the first-run hint is no longer needed */
  hasPlaces?: boolean;
  /** Editor: offered in the add menu as another way to add a place */
  onOpenQuickPins?: () => void;
  /** Editor: a menu, search results or pin placement covers the map, so floating buttons should step aside */
  onOverlayChange?: (open: boolean) => void;
  /** Editor: the place search is in use; on phones the page lowers its panel so the results have room */
  onSearchActiveChange?: (active: boolean) => void;
}

/** One wording for "location is blocked", shared by the editor's button and read-only maps */
const locateDeniedMessage = (language: string) =>
  language === "zh"
    ? "没有定位权限。请在浏览器或手机设置里允许本网站使用位置。"
    : "Location access is off. Allow this site to use your location in the browser or phone settings.";

const MapboxMap: React.FC<Props> = React.memo(({ className, readOnly = false, autoGeolocate = true, ...props }) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const currentSelectMarkerType = useRef("");
  const addMapboxMap = useMapStore((state) => state.addMapboxMap);
  const mapInstance = useMapStore((state) => state.mapboxInstance);
  const { language } = useLanguageStore();
  const languageRef = useRef(language);
  languageRef.current = language;
  // Switching the UI language relabels the base map in place
  useEffect(() => {
    if (mapInstance?.isStyleLoaded()) localizeMapLabels(mapInstance, language);
  }, [mapInstance, language]);
  const t = useTranslation(language);
  
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; lngLat: mapboxgl.LngLat | null }>({
    x: 0,
    y: 0,
    lngLat: null
  });
  
  const [showFloatingMenu, setShowFloatingMenu] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [markerTypeSelected, setMarkerTypeSelected] = useState(false);
  const [selectedMarkerFile, setSelectedMarkerFile] = useState("");
  const [dismissedGuideHint, setDismissedGuideHint] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const geolocateRef = useRef<mapboxgl.GeolocateControl | null>(null);
  const [locateState, setLocateState] = useState<"idle" | "active" | "denied">("idle");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("planpingo:editor-tip-dismissed");
      setDismissedGuideHint(saved === "1");
    } catch {
      setDismissedGuideHint(false);
    }
  }, []);

  const dismissTutorial = () => {
    setDismissedGuideHint(true);
    try {
      window.localStorage.setItem("planpingo:editor-tip-dismissed", "1");
    } catch {}
  };

  // The one-line hint is for an empty route: it goes away for good once the first place is added
  useEffect(() => {
    if (props.hasPlaces && !dismissedGuideHint) dismissTutorial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.hasPlaces]);
  const [mapStyleId, setMapStyleId] = useState("streets");
  const [showStyleMenu, setShowStyleMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  // The query the current results answer; lets the list say "nothing found" instead of vanishing
  const [searchedQuery, setSearchedQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isMobileRef = useRef(false);
  const propsRef = useRef(props);
  const autoGeolocateRef = useRef(autoGeolocate);
  autoGeolocateRef.current = autoGeolocate;
  const userMovedCameraRef = useRef(false);
  const touchHandlersRef = useRef<{
    handleTouchStart: ((e: TouchEvent) => void) | null;
    handleTouchEnd: (() => void) | null;
    handleTouchMove: ((e: TouchEvent) => void) | null;
  }>({ handleTouchStart: null, handleTouchEnd: null, handleTouchMove: null });

  // Keep propsRef and isMobileRef in sync so closures always read latest values
  useEffect(() => { propsRef.current = props; });
  useEffect(() => { isMobileRef.current = isMobile; }, [isMobile]);

  // Detect mobile device
  useEffect(() => {
    const checkMobile = () => {
      const val = window.innerWidth < 640 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      setIsMobile(val);
      isMobileRef.current = val;
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (!mapContainer.current) return;

    mapboxgl.accessToken = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;

    const createdMap = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v12",
      // Without this the map opens on 0,0 (open sea) until geolocation answers, or forever if refused
      ...getInitialEditorView(),
    });
    map.current = createdMap;
    userMovedCameraRef.current = false;
    // Every style load (the first one and each style switch) repaints the stock layers in journal tones
    createdMap.on("style.load", () => tuneBasemap(createdMap));

    let resizeRaf: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && mapContainer.current) {
      resizeObserver = new ResizeObserver(() => {
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          if (map.current === createdMap) {
            try {
              createdMap.resize();
            } catch {}
          }
        });
      });
      resizeObserver.observe(mapContainer.current);
    }

    // Publish map instance once the style JSON has loaded (guarantees getStyle/addSource/addLayer never throw)
    const publishMap = () => {
      if (map.current === createdMap && useMapStore.getState().mapboxInstance !== createdMap) {
        addMapboxMap(createdMap);
      }
    };

    createdMap.once("style.load", () => {
      localizeMapLabels(createdMap, languageRef.current);
      publishMap();
      if (map.current === createdMap) {
        propsRef.current.onLoadMap();
      }
    });

    createdMap.on("dragstart", () => {
      userMovedCameraRef.current = true;
    });
    if (!readOnly) {
      createdMap.on("moveend", () => saveEditorView(createdMap));
    }

    const geolocateControl = new mapboxgl.GeolocateControl({
      positionOptions: {
        enableHighAccuracy: true,
      },
      fitBoundsOptions: {
        zoom: 10,
      },
      trackUserLocation: true,
      showUserHeading: true,
    });

    createdMap.addControl(geolocateControl, "top-left");
    geolocateRef.current = geolocateControl;
    geolocateControl.on("trackuserlocationstart", () => setLocateState("active"));
    geolocateControl.on("trackuserlocationend", () => setLocateState("idle"));
    geolocateControl.on("geolocate", () => setLocateState((prev) => (prev === "denied" ? "active" : prev)));
    geolocateControl.on("error", (err: { code?: number }) => {
      setLocateState(err?.code === 1 ? "denied" : "idle");
      // Read-only maps keep Mapbox's own button, which only greys out: say why and how to turn it back on
      if (readOnly && err?.code === 1) toast.error(locateDeniedMessage(languageRef.current));
    });
    if (readOnly) {
      // Mapbox disables its button with an English "Location not available" title when access was refused earlier
      navigator.permissions
        ?.query({ name: "geolocation" as PermissionName })
        .then((status) => {
          const label = () => {
            const button = createdMap.getContainer().querySelector<HTMLButtonElement>(".mapboxgl-ctrl-geolocate");
            if (!button) return;
            const text = status.state === "denied" ? locateDeniedMessage(languageRef.current) : "";
            if (text) {
              button.title = text;
              button.setAttribute("aria-label", text);
            }
          };
          label();
          status.onchange = label;
        })
        .catch(() => {});
    }
    createdMap.addControl(new mapboxgl.ScaleControl());

    createdMap.on("load", () => {
      publishMap();
      if (map.current === createdMap) {
        propsRef.current.onLoadMap();
        if (
          !readOnly &&
          autoGeolocateRef.current &&
          !userMovedCameraRef.current &&
          typeof navigator !== "undefined" &&
          navigator.geolocation
        ) {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              const { longitude, latitude } = position.coords;
              if (
                map.current === createdMap &&
                autoGeolocateRef.current &&
                !userMovedCameraRef.current
              ) {
                const mobileBottom =
                  typeof window !== "undefined" && window.innerWidth < 768
                    ? Math.round(window.innerHeight * 0.45)
                    : 0;
                createdMap.flyTo({
                  center: [longitude, latitude],
                  zoom: 12,
                  padding: mobileBottom ? { top: 56, bottom: mobileBottom, left: 24, right: 24 } : undefined,
                  duration: 600,
                });
              }
            },
            (error) => {
              console.warn("Geolocation unavailable:", error.message);
            }
          );
        }
      }
    });

    // Add context menu event listener (disabled in read-only mode)
    if (!readOnly) {
      map.current.on("contextmenu", (e) => {
        e.preventDefault();
        if (mapContainer.current) {
          const rect = mapContainer.current.getBoundingClientRect();
          setContextMenu({
            x: rect.left + e.point.x,
            y: rect.top + e.point.y,
            lngLat: e.lngLat
          });
        }
      });
    }

    // Close context menu on map click (only in non-read-only mode)
    if (!readOnly) {
      map.current.on("click", () => {
        setContextMenu({ x: 0, y: 0, lngLat: null });
        setShowFloatingMenu(false);
      });
    }

    // Add touch event listeners for long press detection (disabled in read-only mode)
    const canvas = map.current.getCanvas();
    
    if (!readOnly) {
      const handleTouchStart = (e: TouchEvent) => {
        if (e.touches.length === 1) {
          const touch = e.touches[0];
          const rect = canvas.getBoundingClientRect();
          touchStartPosRef.current = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };

          const timer = setTimeout(() => {
            const point = [touch.clientX - rect.left, touch.clientY - rect.top] as [number, number];
            const lngLat = map.current?.unproject(point);
            if (lngLat) {
              if (currentSelectMarkerType.current) {
                propsRef.current.onAddOneMarker(
                  currentSelectMarkerType.current,
                  lngLat.lng.toString(),
                  lngLat.lat.toString()
                );
                propsRef.current.openCreateMarkerDialog();
                if (navigator.vibrate) navigator.vibrate(50);
              } else {
                setContextMenu({
                  x: rect.left + point[0],
                  y: rect.top + point[1],
                  lngLat: lngLat,
                });
              }
            }
          }, 500);

          longPressTimerRef.current = timer;
        }
      };

      const handleTouchEnd = () => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        touchStartPosRef.current = null;
      };

      const handleTouchMove = (e: TouchEvent) => {
        if (touchStartPosRef.current && e.touches.length === 1) {
          const touch = e.touches[0];
          const rect = canvas.getBoundingClientRect();
          const currentPos = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };

          const distance = Math.sqrt(
            Math.pow(currentPos.x - touchStartPosRef.current.x, 2) +
            Math.pow(currentPos.y - touchStartPosRef.current.y, 2)
          );

          if (distance > 10 && longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
          }
        }
      };

      // Store handlers in ref for cleanup
      touchHandlersRef.current = {
        handleTouchStart,
        handleTouchEnd,
        handleTouchMove
      };

      canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
      canvas.addEventListener('touchend', handleTouchEnd, { passive: true });
      canvas.addEventListener('touchmove', handleTouchMove, { passive: true });
    }

    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      
      // Remove touch event listeners (only if they were added)
      if (!readOnly && touchHandlersRef.current.handleTouchStart) {
        canvas.removeEventListener('touchstart', touchHandlersRef.current.handleTouchStart);
        canvas.removeEventListener('touchend', touchHandlersRef.current.handleTouchEnd!);
        canvas.removeEventListener('touchmove', touchHandlersRef.current.handleTouchMove!);
      }

      resizeObserver?.disconnect();
      if (resizeRaf !== null) {
        cancelAnimationFrame(resizeRaf);
      }
      
      if (map.current === createdMap) {
        createdMap.remove();
        map.current = null;
      }
      if (geolocateRef.current === geolocateControl) geolocateRef.current = null;
      if (useMapStore.getState().mapboxInstance === createdMap) {
        addMapboxMap(null);
      }
    };
  }, [readOnly]);

  // Reset states when switching to read-only mode
  useEffect(() => {
    if (readOnly) {
      setShowFloatingMenu(false);
      setContextMenu({ x: 0, y: 0, lngLat: null });
      currentSelectMarkerType.current = "";
      if (mapInstance?.getCanvas()?.style) {
        mapInstance.getCanvas().style.cursor = "grab";
      }
    }
  }, [readOnly, mapInstance]);

  useEffect(() => {
    if (!mapInstance) return;
    propsRef.current.onLoadMap();

    if (readOnly) return;

    const handleMapClick = (e: mapboxgl.MapMouseEvent) => {
      // Close context menu if open
      setContextMenu((prev) => (prev.lngLat ? { x: 0, y: 0, lngLat: null } : prev));

      if (currentSelectMarkerType.current) {
        const chosenType = currentSelectMarkerType.current;
        propsRef.current.onAddOneMarker(
          chosenType,
          e.lngLat.lng.toString(),
          e.lngLat.lat.toString()
        );
        propsRef.current.openCreateMarkerDialog();
      }
    };

    mapInstance.on("click", handleMapClick);
    return () => {
      mapInstance.off("click", handleMapClick);
    };
  }, [mapInstance, readOnly]);

  useEffect(() => {
    if (!props.createMarkerDialogIsOpen && mapInstance) {
      if (mapInstance.getCanvas()?.style) {
        mapInstance.getCanvas().style.cursor = "grab";
      }
      currentSelectMarkerType.current = "";
      setMarkerTypeSelected(false);
      setSelectedMarkerFile("");
    }
  }, [props.createMarkerDialogIsOpen, mapInstance]);

  useEffect(() => {
    if (readOnly) return;
    const open = () => setShowFloatingMenu(true);
    window.addEventListener(OPEN_ADD_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_ADD_MENU_EVENT, open);
  }, [readOnly]);

  const cancelMarkerSelection = () => {
    if (mapInstance?.getCanvas()?.style) {
      mapInstance.getCanvas().style.cursor = "grab";
    }
    currentSelectMarkerType.current = "";
    setMarkerTypeSelected(false);
    setSelectedMarkerFile("");
  };

  const selectMenu = (fileName: string) => {
    if (readOnly) return; // Disable in read-only mode
    if (mapInstance) {
      mapInstance.getCanvas().style.cursor = markerCursor(fileName);
      currentSelectMarkerType.current = fileName;
      setSelectedMarkerFile(fileName);
      setMarkerTypeSelected(true);
      setDismissedGuideHint(true);
    }
  };

  const handleContextMenuClick = (fileName: string) => {
    if (readOnly) return; // Disable in read-only mode
    if (contextMenu.lngLat) {
      props.onAddOneMarker(
        fileName,
        contextMenu.lngLat.lng.toString(),
        contextMenu.lngLat.lat.toString()
      );
      props.openCreateMarkerDialog();
    }
    setContextMenu({ x: 0, y: 0, lngLat: null });
  };

  const handleStyleChange = (styleId: string) => {
    const selected = MAP_STYLES.find((s) => s.id === styleId);
    if (!selected || !mapInstance) return;
    setShowStyleMenu(false);
    // Re-applying the current style would strip custom lines without firing style.load
    if (styleId === mapStyleId) return;
    setMapStyleId(styleId);
    // A full reload always fires style.load. Diffing two similar styles drops the custom
    // lines silently, so nothing would draw them again.
    mapInstance.setStyle(selected.url, {
      diff: false,
      // Required by the types; these are the library defaults the map was created with
      localFontFamily: null,
      localIdeographFontFamily: "sans-serif",
    });
    mapInstance.once("style.load", () => {
      localizeMapLabels(mapInstance, languageRef.current);
      propsRef.current.onLoadMap();
    });
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!value.trim()) {
      setSearchResults([]);
      setSearchedQuery("");
      return;
    }
    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        // Bias results to the view only once it is zoomed to a city; the country-wide default view
        // is centred near Lanzhou and would pull every "西湖" there
        const center = mapInstance && mapInstance.getZoom() >= 8 ? mapInstance.getCenter() : undefined;
        const results = await searchPlaces(value, language, center ? { lng: center.lng, lat: center.lat } : undefined);
        setSearchResults(results);
      } catch (err) {
        console.error("Place search error:", err);
        setSearchResults([]);
      } finally {
        setSearchedQuery(value.trim());
        setIsSearching(false);
      }
    }, 350);
  };

  const clearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    setSearchedQuery("");
  };

  const handlePickSearchResult = (item: PlaceSearchResult) => {
    const { lng, lat } = item;
    userMovedCameraRef.current = true;
    const mobileBottom =
      typeof window !== "undefined" && window.innerWidth < 768
        ? Math.round(window.innerHeight * 0.48)
        : 0;
    mapInstance?.flyTo({
      center: [lng, lat],
      zoom: 14,
      padding: mobileBottom ? { top: 64, bottom: mobileBottom, left: 28, right: 28 } : undefined,
      duration: 900,
    });
    clearSearch();
    if (!readOnly) {
      if (propsRef.current.onSelectSearchPlace) {
        propsRef.current.onSelectSearchPlace({ title: item.name, lng, lat, placeType: item.placeType });
      } else {
        propsRef.current.onAddOneMarker(item.placeType, lng.toString(), lat.toString());
        propsRef.current.openCreateMarkerDialog();
      }
    }
  };

  const handleLocate = () => {
    if (locateState === "denied") {
      toast.error(locateDeniedMessage(language));
      return;
    }
    if (!geolocateRef.current?.trigger()) {
      toast.error(language === "zh" ? "这个浏览器不能定位" : "This browser cannot get your location");
    }
  };

  const searchResultsVisible =
    !readOnly && (searchResults.length > 0 || isSearching || Boolean(searchedQuery && searchedQuery === searchQuery.trim()));
  const searchActive = searchFocused || searchResultsVisible;

  const onSearchActiveChangeRef = useRef(props.onSearchActiveChange);
  onSearchActiveChangeRef.current = props.onSearchActiveChange;
  useEffect(() => {
    onSearchActiveChangeRef.current?.(searchActive);
  }, [searchActive]);

  const overlayOpen = showFloatingMenu || Boolean(contextMenu.lngLat) || searchActive || markerTypeSelected;
  const onOverlayChangeRef = useRef(props.onOverlayChange);
  onOverlayChangeRef.current = props.onOverlayChange;
  useEffect(() => {
    onOverlayChangeRef.current?.(overlayOpen);
  }, [overlayOpen]);

  // Clamp context menu within viewport so a 290px card never clips or hits bottom sheet
  const clampedMenuX =
    typeof window !== "undefined" ? Math.min(contextMenu.x + 5, window.innerWidth - 300) : contextMenu.x + 5;
  const clampedMenuY =
    typeof window !== "undefined" ? Math.min(contextMenu.y + 5, window.innerHeight - 380) : contextMenu.y + 5;

  return (
    // Editor: Mapbox's own locate button is hidden; the top bar has a labelled one instead
    <div className={cn("relative", !readOnly && "[&_.mapboxgl-ctrl-top-left]:hidden", className)}>
      {/* Own stacking context: marker z-index (up to 60 when highlighted) stays inside the map,
          so markers never paint over page panels such as the mobile bottom sheet (z-30) */}
      <div ref={mapContainer} style={{ width: "100%", height: "100%", isolation: "isolate" }} />

      {/* Unified Top Bar. Editor on phones: back, search, my location, map layers. The add button is the
          thumb-zone "+ Place" there, so the top "+" only shows on wider screens. */}
      <div
        className={cn(
          "absolute top-2.5 right-2.5 z-40 flex items-start justify-between gap-1.5 pointer-events-none",
          readOnly ? "left-11 sm:left-12" : "left-2.5"
        )}
      >
        {!readOnly && props.leadingControl && <div className="pointer-events-auto flex-shrink-0">{props.leadingControl}</div>}
        {!readOnly && (
          <div className="pointer-events-auto flex-1 min-w-0 max-sm:static sm:relative sm:flex-none sm:w-52 md:w-60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder={language === "zh" ? "搜索地点…" : "Search place…"}
                aria-label={language === "zh" ? "搜索地点" : "Search place"}
                className="w-full h-10 md:h-8 pl-7 pr-8 md:pr-6 max-md:text-base md:text-xs bg-white border-[1.5px] border-ink rounded-control shadow-card caret-peach-deep focus:outline-none focus:border-peach-deep focus:ring-4 focus:ring-peach/20 text-ink placeholder:text-[#857B75]"
              />
              {searchQuery && (
                <button
                  onClick={clearSearch}
                  aria-label={language === "zh" ? "清空搜索" : "Clear search"}
                  className="absolute right-0 md:right-0.5 top-1/2 -translate-y-1/2 p-3 md:p-1.5 text-ink-muted hover:text-ink"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {searchResultsVisible && (
              <div
                role="listbox"
                aria-label={language === "zh" ? "搜索结果" : "Search results"}
                // Phones: full width of the top bar, while the page lowers its panel out of the way
                className="mt-1.5 j-paper rounded-card border-[1.5px] border-ink shadow-lift overflow-hidden max-h-72 overflow-y-auto max-sm:absolute max-sm:inset-x-0 max-sm:top-full sm:w-80"
              >
                {isSearching ? (
                  <div className="px-3 py-2.5 text-xs text-ink-muted" role="status">
                    {language === "zh" ? "搜索中…" : "Searching…"}
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-ink-soft leading-relaxed" role="status">
                    {language === "zh"
                      ? `没找到「${searchedQuery}」。换个关键词，或用「+ 地点」在地图上手动落点。`
                      : `Nothing found for "${searchedQuery}". Try other words, or use + Place to drop it on the map.`}
                  </div>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={item.id}
                      role="option"
                      aria-selected={false}
                      onClick={() => handlePickSearchResult(item)}
                      className="w-full text-left px-3 py-2.5 min-h-[44px] hover:bg-butter/20 transition-colors border-b border-dashed border-ink/20 last:border-b-0"
                    >
                      <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                      {item.address && <p className="text-xs text-ink-muted truncate">{item.address}</p>}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Top-right: my location (editor), map layers with the editor's guide, and the add button on wide screens */}
        <div className={cn("pointer-events-auto flex items-center gap-1.5 flex-shrink-0", readOnly && "ml-auto")}>
          {!readOnly && (
            <button
              type="button"
              onClick={handleLocate}
              aria-pressed={locateState === "active"}
              aria-label={
                locateState === "denied"
                  ? language === "zh"
                    ? "我的位置（没有定位权限）"
                    : "My location (location access is off)"
                  : language === "zh"
                  ? "我的位置"
                  : "My location"
              }
              title={
                locateState === "denied"
                  ? language === "zh"
                    ? "没有定位权限，点一下看怎么打开"
                    : "Location access is off; tap to see how to turn it on"
                  : language === "zh"
                  ? "移到我的位置"
                  : "Go to my location"
              }
              className={cn(
                "h-10 w-10 md:h-8 sm:w-auto sm:px-2.5 rounded-control flex items-center justify-center gap-1 text-xs font-medium",
                MAP_CONTROL,
                locateState === "active" && "bg-mint/25 hover:bg-mint/30",
                locateState === "denied" && "text-ink-muted border-dashed"
              )}
            >
              <LocateFixed className={cn("w-3.5 h-3.5 flex-shrink-0", locateState === "active" && "text-mint-deep")} aria-hidden="true" />
              <span className="hidden sm:inline">{language === "zh" ? "我的位置" : "My location"}</span>
            </button>
          )}
          <div className="relative">
            <button
              onClick={() => setShowStyleMenu((v) => !v)}
              className={cn("h-10 w-10 md:h-8 sm:w-auto sm:px-2.5 rounded-control flex items-center justify-center gap-1 text-xs font-medium", MAP_CONTROL)}
              title={language === "zh" ? "地图图层" : "Map layers"}
              aria-label={language === "zh" ? "地图图层" : "Map layers"}
              aria-expanded={showStyleMenu}
            >
              <Layers className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {MAP_STYLES.find((s) => s.id === mapStyleId)?.[language === "zh" ? "labelZh" : "labelEn"]}
              </span>
            </button>
            {showStyleMenu && (
              <div className="absolute right-0 mt-1.5 w-36 j-paper rounded-card border-[1.5px] border-ink shadow-lift py-1 z-50">
                {MAP_STYLES.map((style) => (
                  <button
                    key={style.id}
                    onClick={() => handleStyleChange(style.id)}
                    aria-pressed={mapStyleId === style.id}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 text-left px-3 max-md:h-11 md:py-1.5 text-xs transition-colors",
                      mapStyleId === style.id
                        ? "bg-butter/30 text-ink font-semibold"
                        : "text-ink-soft hover:bg-butter/15 hover:text-ink"
                    )}
                  >
                    {language === "zh" ? style.labelZh : style.labelEn}
                    {mapStyleId === style.id && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                  </button>
                ))}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowStyleMenu(false);
                      setShowGuide(true);
                    }}
                    className="w-full flex items-center gap-1.5 border-t border-dashed border-ink/25 mt-1 pt-1 text-left px-3 max-md:h-11 md:py-1.5 text-xs text-ink-soft hover:bg-butter/15 hover:text-ink"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-mint-deep" aria-hidden="true" />
                    {language === "zh" ? "操作说明" : "How it works"}
                  </button>
                )}
              </div>
            )}
          </div>

          {!readOnly && (
            <button
              type="button"
              className={cn(
                "j-btn j-btn-paper max-md:hidden !min-h-0 h-8 !px-2.5 !rounded-control !border-ink shadow-card !font-semibold gap-1",
                isLongPressing && "scale-105"
              )}
              onClick={() => setShowFloatingMenu((v) => !v)}
              title={t.addMarker}
              aria-label={t.addMarker}
              aria-expanded={showFloatingMenu}
            >
              <Plus className={cn("h-3.5 w-3.5 transition-transform duration-200 flex-shrink-0", showFloatingMenu && "rotate-45")} aria-hidden="true" />
              <span className="text-xs">{t.addMarker}</span>
            </button>
          )}
        </div>
      </div>

      {/* Floating Add Marker Tools Menu & Interactive Hints - Only show in non-read-only mode */}
      {!readOnly && (
        <>
          {/* Step-2 Active Pin Placement Banner (positioned near top so Mobile Bottom Sheet never hides it!) */}
          {markerTypeSelected && !showFloatingMenu && (
            <div className="absolute top-[112px] md:top-[88px] inset-x-3 mx-auto w-fit max-w-[92%] z-40 bg-paper text-ink border-[1.5px] border-ink text-xs font-semibold pl-3.5 pr-1.5 py-1.5 rounded-full shadow-lift flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-peach-deep" aria-hidden="true" />
              <span>
                {language === "zh"
                  ? `已选「${getMarkerLabel(selectedMarkerFile || "studio", language)}」· 点地图落点`
                  : `"${getMarkerLabel(selectedMarkerFile || "studio", language)}" selected · Tap the map to place it`}
              </span>
              <button
                type="button"
                onClick={cancelMarkerSelection}
                className="min-h-[36px] px-3 rounded-full border-[1.5px] border-dashed border-ink/50 hover:border-solid hover:border-ink hover:bg-butter/20 text-xs font-medium"
              >
                {language === "zh" ? "取消" : "Cancel"}
              </button>
            </div>
          )}

          {/* First-run hint: one line for an empty route; it leaves once the first place is added */}
          {!markerTypeSelected &&
            !showFloatingMenu &&
            !contextMenu.lngLat &&
            !dismissedGuideHint &&
            !props.hasPlaces &&
            !showGuide &&
            !searchActive && (
            <div className="absolute top-[112px] md:top-[88px] inset-x-3 mx-auto w-fit max-w-[92%] z-30 bg-paper text-ink text-xs font-medium pl-3.5 pr-1 py-1 rounded-full shadow-card border-[1.5px] border-dashed border-ink/50 flex items-center gap-1.5">
              <span>
                {language === "zh"
                  ? "搜一个地点，或点「+ 地点」选类型后在地图上落点"
                  : "Search a place, or tap + Place and then the map"}
              </span>
              <button
                type="button"
                onClick={dismissTutorial}
                aria-label={language === "zh" ? "关闭提示" : "Dismiss tip"}
                className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-butter/20"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* "How it works": the three steps of making a route, opened from the layers menu */}
          {showGuide && (
            <div
              role="dialog"
              aria-label={language === "zh" ? "操作说明" : "How it works"}
              className="absolute top-[60px] md:top-12 inset-x-3 mx-auto max-w-[340px] z-40 j-paper rounded-sheet shadow-lift p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-lg text-ink">
                  {language === "zh" ? "三步做好一条路线" : "A route in three steps"}
                </p>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setShowGuide(false)}
                  aria-label={language === "zh" ? "关闭操作说明" : "Close"}
                  className="-mr-2 -mt-2 h-11 w-11 shrink-0 rounded-control flex items-center justify-center text-ink-muted hover:text-ink hover:bg-butter/20"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-2 space-y-2.5 text-xs leading-relaxed text-ink-soft">
                {(language === "zh"
                  ? [
                      ["加地点", "在顶部搜地点名；或点「+ 地点」选类型后点地图，也可以直接长按地图。"],
                      ["排好每一天", "拖动地点左边的把手调整顺序；点地点的「⋯」可以移到另一天。"],
                      ["生成路线再保存", "点「生成路线」看每段路程和时间，满意后保存，再选分享方式。"],
                    ]
                  : [
                      ["Add places", "Search at the top, or tap + Place, pick a type and tap the map. Long-press works too."],
                      ["Arrange each day", "Drag a place by its handle to reorder; use its “⋯” to move it to another day."],
                      ["Route, then save", "Tap Route to see each leg's distance and time, save, then choose how to share."],
                    ]
                ).map(([heading, text], i) => (
                  <li key={heading} className="flex gap-2">
                    <span className="mt-px h-5 w-5 shrink-0 rounded-full border-[1.5px] border-ink bg-peach font-round text-micro font-semibold text-ink flex items-center justify-center tabular-nums">
                      {i + 1}
                    </span>
                    <span>
                      <span className="font-semibold text-ink">{heading}</span>
                      <br />
                      {text}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {showFloatingMenu && (
            <>
              <div
                className="fixed inset-0 bg-ink/25 z-40"
                onClick={() => setShowFloatingMenu(false)}
              />
              <div
                className={cn(
                  "absolute z-50",
                  isMobile
                    ? "top-16 inset-x-3 mx-auto max-w-[330px]"
                    : "top-16 right-3 w-[300px]"
                )}
              >
                <ToolsMenu
                  className="w-full"
                  hintMode="select-then-tap"
                  onClickMenu={(fileName) => {
                    setShowFloatingMenu(false);
                    selectMenu(fileName);
                  }}
                  onClose={() => setShowFloatingMenu(false)}
                  onOpenQuickPins={
                    props.onOpenQuickPins
                      ? () => {
                          setShowFloatingMenu(false);
                          props.onOpenQuickPins?.();
                        }
                      : undefined
                  }
                />
              </div>
            </>
          )}
        </>
      )}

      {/* Context Menu (Right-click or Long-press) - Clean 4-col grid, never crushed into 160px! */}
      {!readOnly && contextMenu.lngLat && (
        <>
          <div
            className="fixed inset-0 bg-ink/20 z-40"
            onClick={() => setContextMenu({ x: 0, y: 0, lngLat: null })}
          />
          <div
            className={cn(
              "fixed z-50",
              isMobile
                ? "inset-x-4 top-24 mx-auto max-w-[320px]"
                : "w-[290px]"
            )}
            style={
              isMobile
                ? undefined
                : {
                    left: Math.max(8, clampedMenuX),
                    top: Math.max(8, clampedMenuY),
                  }
            }
          >
            <ToolsMenu
              className="w-full"
              hintMode="place-here"
              onClickMenu={handleContextMenuClick}
              onClose={() => setContextMenu({ x: 0, y: 0, lngLat: null })}
            />
          </div>
        </>
      )}
    </div>
  );
});

MapboxMap.displayName = "MapboxMap";

export default MapboxMap;
