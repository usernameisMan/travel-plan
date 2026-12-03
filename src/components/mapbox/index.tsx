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
import { Plus, Layers, Search, X } from "lucide-react";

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

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v12",
      zoom: 11,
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

    map.current.addControl(geolocateControl, "top-left");
    map.current.addControl(new mapboxgl.ScaleControl());

    map.current.on("load", () => {
      if (map.current) {
        if (!readOnly && autoGeolocateRef.current && typeof navigator !== "undefined" && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              const { longitude, latitude } = position.coords;
              if (map.current && autoGeolocateRef.current) {
                map.current.setCenter([longitude, latitude]);
              }
            },
            (error) => {
              console.warn("Geolocation unavailable:", error.message);
            }
          );
        }
        addMapboxMap(map.current);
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

      canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
      canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
      canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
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
      
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
      addMapboxMap(null);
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
      const orig = e.originalEvent as PointerEvent & TouchEvent;
      const isTouch =
        orig.pointerType === "touch" ||
        orig.type === "touchend" ||
        (typeof TouchEvent !== "undefined" && orig instanceof TouchEvent);
      if (isTouch) return;

      if (currentSelectMarkerType.current) {
        propsRef.current.onAddOneMarker(
          currentSelectMarkerType.current,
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
    }
  }, [props.createMarkerDialogIsOpen, mapInstance]);

  const selectMenu = (fileName: string) => {
    if (readOnly) return; // Disable in read-only mode
    if (mapInstance) {
      mapInstance.getCanvas().style.cursor = `url('/markers/resized/${fileName}.png') 25 51, auto`;
      currentSelectMarkerType.current = fileName;
      setMarkerTypeSelected(true);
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
    setMapStyleId(styleId);
    setShowStyleMenu(false);
    mapInstance.setStyle(selected.url);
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
    mapInstance?.flyTo({ center: [lng, lat], zoom: 14, duration: 900 });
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

  // Clamp context menu within viewport so it never clips off-screen
  const clampedMenuX =
    typeof window !== "undefined" ? Math.min(contextMenu.x + 5, window.innerWidth - 170) : contextMenu.x + 5;
  const clampedMenuY =
    typeof window !== "undefined" ? Math.min(contextMenu.y + 5, window.innerHeight - 320) : contextMenu.y + 5;

  return (
    <div className={cn("relative", className)}>
      <div ref={mapContainer} style={{ width: "100%", height: "100%" }} />

      {/* Top-center Place Search Bar (Search-to-Pin) */}
      {!readOnly && (
        <div className="absolute top-3 left-14 right-28 sm:right-auto sm:w-80 z-30">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={language === "zh" ? "搜索地点并添加到行程…" : "Search places to pin…"}
              className="w-full pl-9 pr-8 py-2 text-sm bg-white/95 backdrop-blur-md border border-purple-200/80 rounded-xl shadow-md focus:outline-none focus:ring-2 focus:ring-purple-400 text-gray-800 placeholder:text-gray-400"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults([]);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {(searchResults.length > 0 || isSearching) && (
            <div className="mt-1.5 bg-white/95 backdrop-blur-md rounded-xl shadow-xl border border-purple-100 overflow-hidden max-h-64 overflow-y-auto">
              {isSearching ? (
                <div className="px-3.5 py-2.5 text-xs text-gray-500">
                  {language === "zh" ? "搜索中…" : "Searching…"}
                </div>
              ) : (
                searchResults.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handlePickSearchResult(item)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-purple-50 transition-colors border-b border-gray-50 last:border-b-0"
                  >
                    <p className="text-sm font-medium text-gray-800 truncate">{item.text}</p>
                    <p className="text-xs text-gray-400 truncate">{item.place_name}</p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-right Map Style Switcher & Add Marker Button (keeps bottom-right clear for AI Assistant) */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
        <div className="relative">
          <button
            onClick={() => setShowStyleMenu((v) => !v)}
            className="h-10 px-3 rounded-xl bg-white/95 backdrop-blur-md border border-purple-200/80 shadow-md hover:bg-purple-50 text-gray-700 flex items-center gap-1.5 text-xs font-medium transition"
            title={language === "zh" ? "切换地图图层" : "Switch map style"}
          >
            <Layers className="w-4 h-4 text-purple-600" />
            <span className="hidden sm:inline">
              {MAP_STYLES.find((s) => s.id === mapStyleId)?.[language === "zh" ? "labelZh" : "labelEn"]}
            </span>
          </button>
          {showStyleMenu && (
            <div className="absolute right-0 mt-1.5 w-28 bg-white/95 backdrop-blur-md rounded-xl shadow-xl border border-purple-100 py-1 z-50">
              {MAP_STYLES.map((style) => (
                <button
                  key={style.id}
                  onClick={() => handleStyleChange(style.id)}
                  className={cn(
                    "w-full text-left px-3 py-1.5 text-xs transition-colors",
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

        {!readOnly && (
          <Button
            className={cn(
              "h-10 px-3 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white shadow-md transition-all duration-200 flex items-center gap-1.5",
              isLongPressing && "scale-105 ring-4 ring-purple-300 ring-opacity-50"
            )}
            onClick={() => setShowFloatingMenu((v) => !v)}
            title={t.addMarker}
          >
            <Plus className={cn("h-4 w-4 transition-transform duration-200", showFloatingMenu && "rotate-45")} />
            <span className="hidden sm:inline text-xs font-medium">
              {language === "zh" ? "添加地点" : "Add Stop"}
            </span>
          </Button>
        )}
      </div>

      {/* Floating Add Marker Tools Menu - Only show in non-read-only mode */}
      {!readOnly && (
        <>
          {/* Instruction text when a marker type is selected */}
          {markerTypeSelected && !showFloatingMenu && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 bg-purple-600/95 text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg border border-purple-400/50 backdrop-blur-sm animate-pulse">
              {isMobile
                ? language === "zh"
                  ? "长按地图任意位置放置标记 📍"
                  : "Long press anywhere on the map to place marker 📍"
                : language === "zh"
                ? "点击地图任意位置放置标记 📍"
                : "Click anywhere on the map to place marker 📍"}
            </div>
          )}

          {showFloatingMenu && (
            <>
              {isMobile && (
                <div
                  className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
                  onClick={() => setShowFloatingMenu(false)}
                />
              )}
              <div
                className={cn(
                  "absolute z-50",
                  isMobile ? "top-16 right-3 left-3" : "top-16 right-3"
                )}
              >
                <ToolsMenu
                  className={isMobile ? "w-full" : "w-[190px]"}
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

      {/* Context Menu (Right-click or Long-press) - Only show in non-read-only mode */}
      {!readOnly && contextMenu.lngLat && (
        <div
          className="fixed z-50 bg-white rounded-lg shadow-lg border border-gray-200"
          style={{
            left: Math.max(8, clampedMenuX),
            top: Math.max(8, clampedMenuY),
          }}
        >
          <ToolsMenu
            className="w-[160px]"
            onClickMenu={handleContextMenuClick}
          />
        </div>
      )}
    </div>
  );
});

MapboxMap.displayName = "MapboxMap";

export default MapboxMap;
