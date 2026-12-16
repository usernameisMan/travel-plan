"use client";

import React, { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import ToolsMenu from "./toolsMenu";
import { cn } from "@/lib/utils";
import { useMapStore } from "@/app/store/mapStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { getMarkerLabel } from "@/constant";
import { Plus, Layers, Search, X, Sparkles, HelpCircle, MapPin } from "lucide-react";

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
  onSelectSearchPlace?: (place: { title: string; lng: number; lat: number; address?: string }) => void;
}

const MapboxMap: React.FC<Props> = React.memo(({ className, readOnly = false, autoGeolocate = true, ...props }) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const currentSelectMarkerType = useRef("");
  const addMapboxMap = useMapStore((state) => state.addMapboxMap);
  const mapInstance = useMapStore((state) => state.mapboxInstance);
  const { language } = useLanguageStore();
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

  const reopenTutorial = () => {
    setDismissedGuideHint(false);
    try {
      window.localStorage.removeItem("planpingo:editor-tip-dismissed");
    } catch {}
  };
  const [mapStyleId, setMapStyleId] = useState("streets");
  const [showStyleMenu, setShowStyleMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Array<{ id: string; text: string; place_name: string; center: [number, number] }>>([]);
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
      zoom: 11,
    });
    map.current = createdMap;
    userMovedCameraRef.current = false;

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
      publishMap();
      if (map.current === createdMap) {
        propsRef.current.onLoadMap();
      }
    });

    createdMap.on("dragstart", () => {
      userMovedCameraRef.current = true;
    });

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
      mapInstance.getCanvas().style.cursor = `url('/markers/resized/${fileName}.png') 25 51, crosshair`;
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
      propsRef.current.onLoadMap();
    });
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!value.trim()) {
      setSearchResults([]);
      return;
    }
    searchTimeoutRef.current = setTimeout(async () => {
      const token = process?.env?.NEXT_PUBLIC_MAPBOX_TOKEN;
      if (!token) return;
      setIsSearching(true);
      try {
        const center = mapInstance?.getCenter();
        const proximity = center ? `&proximity=${center.lng},${center.lat}` : "";
        const lang = language === "zh" ? "zh-Hans" : "en";
        const res = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
            value.trim()
          )}.json?access_token=${token}&limit=5&language=${lang}${proximity}`
        );
        const data = await res.json();
        setSearchResults(
          (data.features || []).map((f: any) => ({
            id: f.id,
            text: f.text,
            place_name: f.place_name,
            center: f.center,
          }))
        );
      } catch (err) {
        console.error("Place search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 350);
  };

  const handlePickSearchResult = (item: { text: string; place_name: string; center: [number, number] }) => {
    const [lng, lat] = item.center;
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
    setSearchQuery("");
    setSearchResults([]);
    if (!readOnly) {
      if (propsRef.current.onSelectSearchPlace) {
        propsRef.current.onSelectSearchPlace({
          title: item.text,
          lng,
          lat,
          address: item.place_name,
        });
      } else {
        propsRef.current.onAddOneMarker("studio", lng.toString(), lat.toString());
        propsRef.current.openCreateMarkerDialog();
      }
    }
  };

  // Clamp context menu within viewport so a 290px card never clips or hits bottom sheet
  const clampedMenuX =
    typeof window !== "undefined" ? Math.min(contextMenu.x + 5, window.innerWidth - 300) : contextMenu.x + 5;
  const clampedMenuY =
    typeof window !== "undefined" ? Math.min(contextMenu.y + 5, window.innerHeight - 380) : contextMenu.y + 5;

  return (
    <div className={cn("relative", className)}>
      <div ref={mapContainer} style={{ width: "100%", height: "100%" }} />

      {/* Unified Top Bar: Compact Place Search + Compact Map Controls */}
      <div className="absolute top-2.5 left-11 sm:left-12 right-2.5 z-40 flex items-start justify-between gap-1.5 pointer-events-none">
        {!readOnly && (
          <div className="pointer-events-auto relative flex-1 max-w-[220px] sm:flex-none sm:w-52 md:w-60 min-w-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={language === "zh" ? "搜索地点…" : "Search place…"}
                aria-label={language === "zh" ? "搜索地点" : "Search place"}
                className="w-full h-10 md:h-8 pl-7 pr-8 md:pr-6 text-xs bg-white border border-purple-200/80 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-purple-400 text-gray-800 placeholder:text-gray-500"
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults([]);
                  }}
                  aria-label={language === "zh" ? "清空搜索" : "Clear search"}
                  className="absolute right-0 md:right-0.5 top-1/2 -translate-y-1/2 p-3 md:p-1.5 text-gray-500 hover:text-gray-700"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {(searchResults.length > 0 || isSearching) && (
              <div className="mt-1.5 w-[240px] sm:w-72 bg-white rounded-xl shadow-xl border border-purple-100 overflow-hidden max-h-64 overflow-y-auto">
                {isSearching ? (
                  <div className="px-3 py-2 text-xs text-gray-500">
                    {language === "zh" ? "搜索中…" : "Searching…"}
                  </div>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handlePickSearchResult(item)}
                      className="w-full text-left px-3 py-2.5 md:py-2 hover:bg-purple-50 transition-colors border-b border-gray-50 last:border-b-0"
                    >
                      <p className="text-xs font-medium text-gray-800 truncate">{item.text}</p>
                      <p className="text-[11px] text-gray-500 truncate">{item.place_name}</p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Top-right Compact Map Style Switcher, Tutorial Help & Add Marker Button */}
        <div className={cn("pointer-events-auto flex items-center gap-1.5 flex-shrink-0", readOnly && "ml-auto")}>
          <div className="relative">
            <button
              onClick={() => setShowStyleMenu((v) => !v)}
              className="h-10 w-10 md:h-8 sm:w-auto sm:px-2.5 rounded-lg bg-white border border-purple-200/80 shadow-sm hover:bg-purple-50 text-gray-700 flex items-center justify-center gap-1 text-xs font-medium transition"
              title={language === "zh" ? "切换地图图层" : "Switch map style"}
              aria-label={language === "zh" ? "切换地图图层" : "Switch map style"}
              aria-expanded={showStyleMenu}
            >
              <Layers className="w-3.5 h-3.5 text-purple-600 flex-shrink-0" />
              <span className="hidden sm:inline">
                {MAP_STYLES.find((s) => s.id === mapStyleId)?.[language === "zh" ? "labelZh" : "labelEn"]}
              </span>
            </button>
            {showStyleMenu && (
              <div className="absolute right-0 mt-1.5 w-24 bg-white rounded-xl shadow-xl border border-purple-100 py-1 z-50">
                {MAP_STYLES.map((style) => (
                  <button
                    key={style.id}
                    onClick={() => handleStyleChange(style.id)}
                    className={cn(
                      "w-full text-left px-3 max-md:h-11 md:py-1.5 text-xs transition-colors",
                      mapStyleId === style.id
                        ? "bg-purple-50 text-purple-700 font-semibold"
                        : "text-gray-700 hover:bg-gray-50"
                    )}
                  >
                    {language === "zh" ? style.labelZh : style.labelEn}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!readOnly && dismissedGuideHint && (
            <button
              type="button"
              onClick={reopenTutorial}
              className="h-10 w-10 md:h-8 md:w-8 rounded-lg bg-white border border-purple-200/80 shadow-sm hover:bg-purple-50 text-purple-600 flex items-center justify-center transition"
              title={language === "zh" ? "查看操作教程" : "Show tutorial"}
              aria-label={language === "zh" ? "查看操作教程" : "Show tutorial"}
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          )}

          {!readOnly && (
            <Button
              className={cn(
                "h-10 w-10 md:h-8 p-0 sm:w-auto sm:px-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white shadow-sm transition-all duration-200 flex items-center justify-center gap-1",
                isLongPressing && "scale-105 ring-4 ring-purple-300 ring-opacity-50"
              )}
              onClick={() => setShowFloatingMenu((v) => !v)}
              title={t.addMarker}
              aria-label={t.addMarker}
            >
              <Plus className={cn("h-3.5 w-3.5 transition-transform duration-200 flex-shrink-0", showFloatingMenu && "rotate-45")} />
              <span className="hidden sm:inline text-xs font-medium">
                {language === "zh" ? "添加地点" : "Add Stop"}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Floating Add Marker Tools Menu & Interactive Hints - Only show in non-read-only mode */}
      {!readOnly && (
        <>
          {/* Step-2 Active Pin Placement Banner (positioned near top so Mobile Bottom Sheet never hides it!) */}
          {markerTypeSelected && !showFloatingMenu && (
            <div className="absolute top-[112px] md:top-[88px] inset-x-3 mx-auto w-fit max-w-[92%] z-40 bg-purple-700 text-white text-xs font-semibold pl-3.5 pr-2 py-2 rounded-full shadow-lg flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              <span>
                {language === "zh"
                  ? `已选「${getMarkerLabel(selectedMarkerFile || "studio", language)}」· 请点击地图任意位置落点`
                  : `Selected "${getMarkerLabel(selectedMarkerFile || "studio", language)}" · Tap map to place`}
              </span>
              <button
                type="button"
                onClick={cancelMarkerSelection}
                className="tap-area px-2 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-[11px]"
              >
                {language === "zh" ? "取消" : "Cancel"}
              </button>
            </div>
          )}

          {/* First-Time Dismissible Tutorial Card */}
          {!markerTypeSelected && !showFloatingMenu && !contextMenu.lngLat && !dismissedGuideHint && (
            <div className="absolute top-[112px] md:top-[88px] left-2.5 right-2.5 sm:right-auto sm:w-[360px] z-30 bg-white text-gray-700 rounded-2xl p-3.5 shadow-lg border border-purple-100 space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                  <Sparkles className="w-3.5 h-3.5 flex-shrink-0 text-purple-600" aria-hidden="true" />
                  {language === "zh" ? "快速上手教程" : "Quick Start Guide"}
                </span>
                <button
                  type="button"
                  onClick={dismissTutorial}
                  className="tap-area inline-flex items-center gap-1 text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-full transition"
                >
                  <span>{language === "zh" ? "知道了" : "Got it"}</span>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-xs leading-relaxed marker:font-semibold marker:text-purple-700">
                <li>
                  {language === "zh"
                    ? "搜地点：在顶部搜索框输入景点或餐厅直接添加"
                    : "Search places in the top bar to add directly"}
                </li>
                <li>
                  {language === "zh"
                    ? "手动标点：点右上角「+」选分类图标，再点击地图落点（或直接长按地图）"
                    : "Tap '+' top-right, pick an icon, then tap the map (or long-press the map)"}
                </li>
                <li>
                  {language === "zh"
                    ? "快捷标记：点「快捷标记」既可按当前 GPS 位置直接新建标记，也可从列表选用已有标记加入行程"
                    : "Tap 'Quick Pins' to capture your live GPS spot or insert saved pins into this trip"}
                </li>
                <li>
                  {language === "zh"
                    ? "AI 规划：点右下角 AI 按钮输入想法，让 AI 自动生成路线"
                    : "Tap the AI button bottom-right to auto-generate routes with AI"}
                </li>
              </ol>
            </div>
          )}

          {showFloatingMenu && (
            <>
              <div
                className="fixed inset-0 bg-black/25 z-40"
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
            className="fixed inset-0 bg-black/20 z-40"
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
