"use client";

import React, { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import MapboxMap from "@/components/mapbox";
import TravelTracks, { DAY_COLORS, RouteLegStat } from "@/components/traveTracks";
import CreateMarkerDialog from "@/components/dialogs/createMarkerDialog";
import { useMapStore } from "@/app/store/mapStore";
import mapboxgl from "mapbox-gl";
import _ from "lodash";
import { DayTrack } from "@/components/traveTracks/Track";
import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useSearchParams } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import AiPlanner from "@/components/AiPlanner";
import { toast } from "@/components/ui/toaster";
import { Crosshair } from "lucide-react";

function haversineKm(a: { lng: string; lat: string }, b: { lng: string; lat: string }): number {
  const R = 6371;
  const lat1 = (parseFloat(a.lat) * Math.PI) / 180;
  const lat2 = (parseFloat(b.lat) * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((parseFloat(b.lng) - parseFloat(a.lng)) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pathTotalKm<T extends { location: { lng: string; lat: string } }>(items: T[]): number {
  let sum = 0;
  for (let i = 0; i < items.length - 1; i++) {
    sum += haversineKm(items[i].location, items[i + 1].location);
  }
  return sum;
}

// Nearest-neighbor + 2-opt TSP keeping stop 0 as starting anchor
function optimizeStopsOrder<T extends { location: { lng: string; lat: string } }>(items: T[]): T[] {
  if (items.length < 3) return items;
  const remaining = items.slice(1);
  const route: T[] = [items[0]];
  while (remaining.length > 0) {
    const last = route[route.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(last.location, remaining[i].location);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    route.push(remaining.splice(bestIdx, 1)[0]);
  }
  // 2-opt refinement (anchor index 0 fixed)
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const before =
          haversineKm(route[i - 1].location, route[i].location) +
          (j + 1 < route.length ? haversineKm(route[j].location, route[j + 1].location) : 0);
        const after =
          haversineKm(route[i - 1].location, route[j].location) +
          (j + 1 < route.length ? haversineKm(route[i].location, route[j + 1].location) : 0);
        if (after + 0.01 < before) {
          const reversed = route.slice(i, j + 1).reverse();
          route.splice(i, j - i + 1, ...reversed);
          improved = true;
        }
      }
    }
  }
  return route;
}

const TravelPlanWithSearchParams = () => {
  const { isAuthenticated, isLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const currentTrackRef = useRef<any>({});
  const markersMapRef = useRef<Map<string, { marker: mapboxgl.Marker; el: HTMLDivElement; labelEl: HTMLDivElement }>>(new Map());
  const routeAbortRef = useRef<AbortController | null>(null);

  const [tracks, setTracks] = useState<DayTrack[]>([]);
  const [createMarkerDialogIsOpen, setOpenCreateMarkerDialog] = useState<boolean>(false);
  const [dialogPreset, setDialogPreset] = useState<{
    mode: "create" | "edit";
    title?: string;
    description?: string;
    type?: string;
    editTarget?: { dayIndex: number; trackIndex: number };
  }>({ mode: "create" });

  const [transportMode, setTransportMode] = useState<string>("driving");
  const [pendingDrawMode, setPendingDrawMode] = useState<string | null>(null);
  const [isRouting, setIsRouting] = useState<boolean>(false);
  const [routeLegStats, setRouteLegStats] = useState<Record<string, RouteLegStat>>({});

  const [currentDayIndex, setCurrentDayIndex] = useState<number>(0);
  const [showAllDaysOnMap, setShowAllDaysOnMap] = useState<boolean>(false);
  const [activeMarkerKey, setActiveMarkerKey] = useState<string | null>(null);
  const [hoveredMarkerKey, setHoveredMarkerKey] = useState<string | null>(null);

  const [isInitialized, setIsInitialized] = useState(false);
  const [isMobileView, setIsMobileView] = useState<"tracks" | "map">("map");
  const [hasInitializedMap, setHasInitializedMap] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const searchParams = useSearchParams();
  const packetId = searchParams.get("packetId");
  const openAiFromQuery = searchParams.get("ai") === "true";

  const [currentPacket, setCurrentPacket] = useState<any>(null);
  const [packetName, setPacketName] = useState<string>(t.myTravelPlan);
  const [packetDescription, setPacketDescription] = useState<string>(t.carefullyPlannedRoute);

  // Warn user before leaving with unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Resize Mapbox canvas when toggling back to map view on mobile
  useEffect(() => {
    if (isMobileView === "map" && mapInstance) {
      const timer = setTimeout(() => {
        try {
          mapInstance.resize();
        } catch {
          // ignore
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isMobileView, mapInstance]);

  // Sync tracks when packet is saved/updated
  const handlePacketUpdate = (newPacket: any) => {
    setCurrentPacket(newPacket);
    if (newPacket?.name) setPacketName(newPacket.name);
    if (newPacket?.description) setPacketDescription(newPacket.description);

    if (newPacket?.itineraryDays && Array.isArray(newPacket.itineraryDays)) {
      const updatedTracks: DayTrack[] = newPacket.itineraryDays.map((item: any, idx: number) => ({
        ...item,
        day: item.day || `Day ${item.dayNumber || idx + 1}`,
        dayText: item.name || item.dayText || `Day ${item.dayNumber || idx + 1}`,
        description: item.description || "",
        markers:
          item.markers?.map((marker: any) => ({
            ...marker,
            location: {
              lng: String(marker?.lng ?? marker?.location?.lng ?? 0),
              lat: String(marker?.lat ?? marker?.location?.lat ?? 0),
            },
          })) || [],
      }));
      setTracks(updatedTracks);
    }
  };

  const getMarkers = useCallback(async (): Promise<any> => {
    if (!packetId) return null;
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently();
        useAuthStore.getState().setToken(token);
      }

      const data = (await http.get(`/api/packets/${packetId}`)) as any;

      if (data?.data) {
        data.data.itineraryDays =
          data.data.itineraryDays?.map((item: any, idx: number) => ({
            ...item,
            day: item.day || `Day ${item.dayNumber || idx + 1}`,
            dayText: item.name || item.dayText || `Day ${item.dayNumber || idx + 1}`,
            description: item.description || "",
            markers:
              item.markers?.map((marker: any) => ({
                ...marker,
                location: {
                  lng: String(marker?.lng ?? 0),
                  lat: String(marker?.lat ?? 0),
                },
              })) || [],
          })) || [];
      }
      return data;
    } catch (error) {
      console.error("Error fetching markers:", error);
      toast.error(language === "zh" ? "加载行程失败，请刷新重试" : "Failed to load travel plan");
      return null;
    }
  }, [packetId, getAccessTokenSilently, language]);

  // Wait for Auth0 before loading packet data
  useEffect(() => {
    if (isLoading || !isAuthenticated || isInitialized) return;

    const initializeTracks = async () => {
      try {
        setHasInitializedMap(false);
        const defaultDayText = language === "zh" ? "第1天" : "Day 1";

        if (packetId) {
          const response = await getMarkers();
          const savedTracks = response?.data?.itineraryDays || [];
          setCurrentPacket(response?.data || null);

          if (response?.data?.name) setPacketName(response.data.name);
          if (response?.data?.description) setPacketDescription(response.data.description);

          if (Array.isArray(savedTracks) && savedTracks.length > 0) {
            setTracks(savedTracks);
            setCurrentDayIndex(0);
          } else {
            setTracks([{ day: "Day 1", dayText: defaultDayText, description: "", markers: [] }]);
          }
        } else {
          setTracks([{ day: "Day 1", dayText: defaultDayText, description: "", markers: [] }]);
          setCurrentPacket(null);
          setPacketName(t.myTravelPlan);
          setPacketDescription(t.carefullyPlannedRoute);
        }
        setHasUnsavedChanges(false);
        setIsInitialized(true);
      } catch (error) {
        console.error("Error initializing tracks:", error);
        setTracks([{ day: "Day 1", dayText: "Day 1", description: "", markers: [] }]);
        setCurrentPacket(null);
        setIsInitialized(true);
      }
    };

    initializeTracks();
  }, [isLoading, isAuthenticated, isInitialized, packetId, getMarkers, language, t.myTravelPlan, t.carefullyPlannedRoute]);

  useEffect(() => {
    setIsInitialized(false);
    setHasInitializedMap(false);
    setRouteLegStats({});
    setHasUnsavedChanges(false);
  }, [packetId]);

  // Cleanly remove all Mapbox Marker instances (zero leaks!)
  const clearMapMarkers = useCallback(() => {
    markersMapRef.current.forEach(({ marker }) => {
      try {
        marker.remove();
      } catch {
        // ignore if map already removed
      }
    });
    markersMapRef.current.clear();
  }, []);

  const clearRouteLayers = useCallback(() => {
    if (!mapInstance) return;
    try {
      const layers = mapInstance.getStyle()?.layers || [];
      layers.forEach((layer: any) => {
        if (layer.id.startsWith("route-segment-") || layer.id.startsWith("route-arrows-")) {
          if (mapInstance.getLayer(layer.id)) mapInstance.removeLayer(layer.id);
        }
      });
      const sources = mapInstance.getStyle()?.sources || {};
      Object.keys(sources).forEach((sourceId) => {
        if (sourceId.startsWith("route-segment-")) {
          if (mapInstance.getSource(sourceId)) mapInstance.removeSource(sourceId);
        }
      });
    } catch {
      // ignore if style not loaded yet
    }
  }, [mapInstance]);

  // Fit map to all markers on initial load of an existing plan
  const initializeMapPosition = useCallback(() => {
    if (!mapInstance || hasInitializedMap) return;

    const coords: [number, number][] = [];
    tracks.forEach((day) => {
      day.markers?.forEach((m: any) => {
        const lng = parseFloat(m?.location?.lng);
        const lat = parseFloat(m?.location?.lat);
        if (!Number.isNaN(lng) && !Number.isNaN(lat)) {
          coords.push([lng, lat]);
        }
      });
    });

    if (coords.length === 1) {
      mapInstance.flyTo({ center: coords[0], zoom: 14, duration: 1200 });
    } else if (coords.length > 1) {
      const bounds = coords.reduce(
        (b, c) => b.extend(c as mapboxgl.LngLatLike),
        new mapboxgl.LngLatBounds(coords[0], coords[0])
      );
      mapInstance.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: 60, right: 60 },
        maxZoom: 14,
        duration: 1200,
      });
    }

    setHasInitializedMap(true);
  }, [mapInstance, hasInitializedMap, tracks]);

  // Render smart, non-overlapping markers with Day Focus & click/hover sync
  const renderMarkers = useCallback(() => {
    if (!mapInstance || !(mapInstance instanceof mapboxgl.Map) || !(mapInstance as any)._container) {
      return;
    }

    clearMapMarkers();

    if (!Array.isArray(tracks) || tracks.length === 0) return;

    tracks.forEach((dayTrack: DayTrack, dayIndex: number) => {
      const isCurrentDay = dayIndex === currentDayIndex;
      if (!isCurrentDay && !showAllDaysOnMap) return;

      const dayColor = DAY_COLORS[dayIndex % DAY_COLORS.length];

      dayTrack?.markers?.forEach((track: any, idx: number) => {
        if (!track?.location) return;
        const lng = parseFloat(track.location.lng);
        const lat = parseFloat(track.location.lat);
        if (Number.isNaN(lng) || Number.isNaN(lat)) return;

        const key = `${dayIndex}-${idx}`;
        const el = document.createElement("div");
        el.className = "planpingo-marker";
        el.style.position = "relative";
        el.style.cursor = "pointer";
        el.style.display = "flex";
        el.style.flexDirection = "column";
        el.style.alignItems = "center";
        el.style.transition = "transform 160ms ease, opacity 160ms ease";
        el.style.opacity = isCurrentDay ? "1" : "0.55";
        el.style.zIndex = isCurrentDay ? "10" : "2";

        // Pin body with icon + numbered badge
        const pinWrap = document.createElement("div");
        pinWrap.style.position = "relative";
        pinWrap.style.width = isCurrentDay ? "40px" : "30px";
        pinWrap.style.height = isCurrentDay ? "40px" : "30px";
        pinWrap.style.borderRadius = "9999px";
        pinWrap.style.background = "#ffffff";
        pinWrap.style.border = `3px solid ${dayColor}`;
        pinWrap.style.boxShadow = "0 4px 12px rgba(0,0,0,0.22)";
        pinWrap.style.display = "flex";
        pinWrap.style.alignItems = "center";
        pinWrap.style.justifyContent = "center";

        const iconImg = document.createElement("img");
        iconImg.src = `/markers/resized/${track.type || "star"}.png`;
        iconImg.alt = track.title || "";
        iconImg.style.width = isCurrentDay ? "22px" : "16px";
        iconImg.style.height = isCurrentDay ? "22px" : "16px";
        iconImg.style.objectFit = "contain";
        iconImg.style.pointerEvents = "none";
        pinWrap.appendChild(iconImg);

        // Step number badge
        const badge = document.createElement("div");
        badge.innerText = isCurrentDay ? String(idx + 1) : `D${dayIndex + 1}·${idx + 1}`;
        badge.style.position = "absolute";
        badge.style.top = "-6px";
        badge.style.right = "-6px";
        badge.style.minWidth = "18px";
        badge.style.height = "18px";
        badge.style.padding = "0 4px";
        badge.style.borderRadius = "9999px";
        badge.style.background = dayColor;
        badge.style.color = "#ffffff";
        badge.style.fontSize = "10px";
        badge.style.fontWeight = "700";
        badge.style.display = "flex";
        badge.style.alignItems = "center";
        badge.style.justifyContent = "center";
        badge.style.border = "1.5px solid #ffffff";
        badge.style.boxShadow = "0 1px 4px rgba(0,0,0,0.25)";
        pinWrap.appendChild(badge);

        el.appendChild(pinWrap);

        // Pointer triangle
        const tail = document.createElement("div");
        tail.style.width = "0";
        tail.style.height = "0";
        tail.style.borderLeft = "6px solid transparent";
        tail.style.borderRight = "6px solid transparent";
        tail.style.borderTop = `7px solid ${dayColor}`;
        tail.style.marginTop = "-1px";
        el.appendChild(tail);

        // Clean hover/active tooltip (prevents permanent label overlap!)
        const labelEl = document.createElement("div");
        labelEl.innerText = track.title || "";
        labelEl.style.position = "absolute";
        labelEl.style.bottom = "calc(100% + 6px)";
        labelEl.style.left = "50%";
        labelEl.style.transform = "translateX(-50%)";
        labelEl.style.background = "rgba(17, 24, 39, 0.92)";
        labelEl.style.color = "#ffffff";
        labelEl.style.fontSize = "12px";
        labelEl.style.fontWeight = "500";
        labelEl.style.padding = "3px 8px";
        labelEl.style.borderRadius = "8px";
        labelEl.style.whiteSpace = "nowrap";
        labelEl.style.maxWidth = "180px";
        labelEl.style.overflow = "hidden";
        labelEl.style.textOverflow = "ellipsis";
        labelEl.style.pointerEvents = "none";
        labelEl.style.boxShadow = "0 4px 10px rgba(0,0,0,0.2)";
        labelEl.style.opacity = "0";
        labelEl.style.transition = "opacity 140ms ease";
        el.appendChild(labelEl);

        el.addEventListener("mouseenter", () => {
          el.style.zIndex = "50";
          el.style.transform = "scale(1.12)";
          labelEl.style.opacity = "1";
        });
        el.addEventListener("mouseleave", () => {
          el.style.zIndex = isCurrentDay ? "10" : "2";
          el.style.transform = "scale(1)";
          labelEl.style.opacity = "0";
        });
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (dayIndex !== currentDayIndex) {
            setCurrentDayIndex(dayIndex);
          }
          setActiveMarkerKey(key);
          mapInstance.flyTo({ center: [lng, lat], zoom: Math.max(mapInstance.getZoom(), 14), duration: 700 });
          setTimeout(() => {
            const cardEl = document.getElementById(`stop-card-${idx}`);
            cardEl?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
        });

        const marker = new mapboxgl.Marker({
          element: el,
          anchor: "bottom",
        })
          .setLngLat([lng, lat])
          .addTo(mapInstance);

        markersMapRef.current.set(key, { marker, el, labelEl });
      });
    });
  }, [mapInstance, tracks, currentDayIndex, showAllDaysOnMap, clearMapMarkers]);

  // Sync hover/active highlight from sidebar to map marker
  useEffect(() => {
    markersMapRef.current.forEach(({ el, labelEl }, key) => {
      const isHighlighted = key === hoveredMarkerKey || key === activeMarkerKey;
      const isCurrentDay = key.startsWith(`${currentDayIndex}-`);
      if (isHighlighted) {
        el.style.transform = "scale(1.18)";
        el.style.zIndex = "60";
        el.style.opacity = "1";
        labelEl.style.opacity = "1";
      } else {
        el.style.transform = "scale(1)";
        el.style.zIndex = isCurrentDay ? "10" : "2";
        el.style.opacity = isCurrentDay ? "1" : "0.55";
        labelEl.style.opacity = "0";
      }
    });
  }, [hoveredMarkerKey, activeMarkerKey, currentDayIndex]);

  const onLoadMap = useCallback(() => {
    renderMarkers();
    if (isInitialized) {
      initializeMapPosition();
    }
  }, [renderMarkers, isInitialized, initializeMapPosition]);

  useEffect(() => {
    if (!isInitialized || !mapInstance) return;
    renderMarkers();
    if (!hasInitializedMap) {
      initializeMapPosition();
    }
  }, [tracks, currentDayIndex, showAllDaysOnMap, mapInstance, isInitialized, hasInitializedMap, renderMarkers, initializeMapPosition]);

  // Clean up markers & in-flight route fetches on unmount
  useEffect(() => {
    return () => {
      clearMapMarkers();
      routeAbortRef.current?.abort();
    };
  }, [clearMapMarkers]);

  const openCreateMarkerDialogHandle = () => {
    setDialogPreset({ mode: "create" });
    setOpenCreateMarkerDialog(true);
  };

  const handleSelectSearchPlace = useCallback(
    (place: { title: string; lng: number; lat: number; address?: string }) => {
      currentTrackRef.current = {
        type: "studio",
        location: { lng: String(place.lng), lat: String(place.lat) },
      };
      setDialogPreset({
        mode: "create",
        title: place.title,
        description: place.address || "",
        type: "studio",
      });
      setOpenCreateMarkerDialog(true);
    },
    []
  );

  const handleEditTrack = (dayIndex: number, trackIndex: number) => {
    const target = tracks[dayIndex]?.markers?.[trackIndex];
    if (!target) return;
    setDialogPreset({
      mode: "edit",
      title: target.title,
      description: target.description || "",
      type: target.type,
      editTarget: { dayIndex, trackIndex },
    });
    setOpenCreateMarkerDialog(true);
  };

  const handleMarkerDialogConfirm = (title: string, description: string, type?: string) => {
    if (dialogPreset.mode === "edit" && dialogPreset.editTarget) {
      const { dayIndex, trackIndex } = dialogPreset.editTarget;
      const newTracks = _.cloneDeep(tracks);
      const target = newTracks[dayIndex]?.markers?.[trackIndex];
      if (target) {
        target.title = title;
        target.description = description;
        if (type) target.type = type;
        setTracks(newTracks);
        setHasUnsavedChanges(true);
        toast.success(language === "zh" ? "已更新地点信息" : "Stop updated");
      }
      return;
    }

    if (!currentTrackRef.current?.location?.lng) {
      toast.error(t.noLocationData);
      return;
    }
    if (!mapInstance) {
      toast.error(t.mapNotLoaded);
      return;
    }

    const newTracks = _.cloneDeep(tracks);
    if (newTracks.length === 0) {
      newTracks.push({
        day: "Day 1",
        dayText: language === "zh" ? "第1天" : "Day 1",
        description: "",
        markers: [],
      });
      setCurrentDayIndex(0);
    }

    const validDayIndex = Math.min(currentDayIndex, newTracks.length - 1);
    if (!Array.isArray(newTracks[validDayIndex].markers)) {
      newTracks[validDayIndex].markers = [];
    }

    newTracks[validDayIndex].markers.push({
      ...currentTrackRef.current,
      type: type || currentTrackRef.current.type || "star",
      title,
      description,
    });

    setTracks(newTracks);
    setHasUnsavedChanges(true);
    currentTrackRef.current = {};
    toast.success(language === "zh" ? `已添加「${title}」` : `Added "${title}"`);
  };

  const onAddOneMarker = useCallback((fileName: string, lng: string, lat: string) => {
    currentTrackRef.current = {
      type: fileName,
      location: { lng, lat },
    };
  }, []);

  // Unified route drawer for either single day or all days (with AbortController & leg stats!)
  const drawRoutes = useCallback(
    async (mode: string, scope: "current" | "all") => {
      if (!mapInstance) return;

      let effectiveProfile = mode;
      if (mode === "transit") {
        toast.info(t.transitNotSupported);
        effectiveProfile = "walking";
      }

      const dayIndices =
        scope === "current"
          ? [Math.min(currentDayIndex, Math.max(0, tracks.length - 1))]
          : tracks.map((_, i) => i);

      if (scope === "current") {
        const dayMarkers = tracks[dayIndices[0]]?.markers || [];
        if (dayMarkers.length < 2) {
          toast.info(t.needTwoMarkers);
          return;
        }
      }

      // Abort any previous in-flight route request
      routeAbortRef.current?.abort();
      const controller = new AbortController();
      routeAbortRef.current = controller;

      setIsRouting(true);
      clearRouteLayers();

      const nextStats: Record<string, RouteLegStat> = scope === "all" ? {} : { ...routeLegStats };

      try {
        for (const dayIndex of dayIndices) {
          const dayTracks = tracks[dayIndex]?.markers || [];
          if (dayTracks.length < 2) continue;
          const color = DAY_COLORS[dayIndex % DAY_COLORS.length];

          for (let i = 0; i < dayTracks.length - 1; i++) {
            if (controller.signal.aborted) return;
            const from = dayTracks[i];
            const to = dayTracks[i + 1];
            if (!from?.location || !to?.location) continue;

            const waypoints = `${parseFloat(from.location.lng)},${parseFloat(
              from.location.lat
            )};${parseFloat(to.location.lng)},${parseFloat(to.location.lat)}`;

            try {
              const response = await fetch(
                `https://api.mapbox.com/directions/v5/mapbox/${effectiveProfile}/${waypoints}?geometries=geojson&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`,
                { signal: controller.signal }
              );
              const data = await response.json();
              if (controller.signal.aborted) return;
              if (!data.routes || data.routes.length === 0) continue;

              const route = data.routes[0];
              nextStats[`${dayIndex}-${i}`] = {
                distance: route.distance || 0,
                duration: route.duration || 0,
              };

              const segmentSourceId = `route-segment-${dayIndex}-${i}`;
              if (mapInstance.getSource(segmentSourceId)) continue;

              mapInstance.addSource(segmentSourceId, {
                type: "geojson",
                data: { type: "Feature", properties: {}, geometry: route.geometry },
              });
              mapInstance.addLayer({
                id: `route-segment-casing-${dayIndex}-${i}`,
                type: "line",
                source: segmentSourceId,
                layout: { "line-join": "round", "line-cap": "round" },
                paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.6 },
              });
              mapInstance.addLayer({
                id: segmentSourceId,
                type: "line",
                source: segmentSourceId,
                layout: { "line-join": "round", "line-cap": "round" },
                paint: { "line-color": color, "line-width": 4.5, "line-opacity": 0.92 },
              });
              mapInstance.addLayer({
                id: `route-arrows-${dayIndex}-${i}`,
                type: "symbol",
                source: segmentSourceId,
                layout: {
                  "symbol-placement": "line",
                  "text-field": "▶",
                  "text-size": 11,
                  "text-allow-overlap": false,
                  "text-ignore-placement": false,
                  "text-keep-upright": false,
                  "symbol-spacing": 120,
                },
                paint: {
                  "text-color": "#ffffff",
                  "text-halo-color": color,
                  "text-halo-width": 1.5,
                  "text-opacity": 0.9,
                },
              });
            } catch (err: any) {
              if (err?.name === "AbortError") return;
              console.error("Error generating segment", dayIndex, i, err);
            }
          }
        }

        if (!controller.signal.aborted) {
          setRouteLegStats(nextStats);
          if (scope === "all") setShowAllDaysOnMap(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsRouting(false);
        }
      }
    },
    [mapInstance, tracks, currentDayIndex, clearRouteLayers, routeLegStats, t.transitNotSupported, t.needTwoMarkers]
  );

  const createTracksPath = useCallback((mode: string) => drawRoutes(mode, "current"), [drawRoutes]);
  const createAllTracksPath = useCallback((mode: string) => drawRoutes(mode, "all"), [drawRoutes]);

  const handleTracksChange = (newTracks: DayTrack[]) => {
    if (!Array.isArray(newTracks)) return;
    setTracks(newTracks);
    setHasUnsavedChanges(true);
  };

  useEffect(() => {
    if (!pendingDrawMode || !mapInstance || tracks.length === 0) return;
    drawRoutes(pendingDrawMode, "all");
    setPendingDrawMode(null);
  }, [tracks, pendingDrawMode, mapInstance, drawRoutes]);

  // Apply AI-generated route (supports both Replace and Append, safely resets currentDayIndex!)
  const handleApplyAiRoute = (newTracks: DayTrack[], mode: "replace" | "append" = "replace") => {
    const previousTracks = _.cloneDeep(tracks);
    let finalTracks: DayTrack[];

    if (mode === "append") {
      const existingNonEmpty = tracks.filter((d) => (d.markers?.length || 0) > 0);
      const offset = existingNonEmpty.length;
      const renumbered = newTracks.map((d, i) => ({
        ...d,
        day: `Day ${offset + i + 1}`,
        dayText: d.dayText || (language === "zh" ? `第${offset + i + 1}天` : `Day ${offset + i + 1}`),
      }));
      finalTracks = [...existingNonEmpty, ...renumbered];
    } else {
      finalTracks = newTracks;
    }

    setTracks(finalTracks);
    setCurrentDayIndex(0);
    setShowAllDaysOnMap(true);
    setHasUnsavedChanges(true);

    toast.success(
      language === "zh"
        ? `已将 ${newTracks.length} 天行程应用到画布`
        : `Applied ${newTracks.length}-day itinerary`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => {
          setTracks(previousTracks);
          setCurrentDayIndex(0);
        },
        duration: 6000,
      }
    );

    if (!mapInstance) return;

    const coords: [number, number][] = [];
    finalTracks.forEach((day) => {
      day.markers?.forEach((marker: any) => {
        const lng = parseFloat(marker.location?.lng);
        const lat = parseFloat(marker.location?.lat);
        if (!Number.isNaN(lng) && !Number.isNaN(lat)) coords.push([lng, lat]);
      });
    });
    if (coords.length === 0) return;

    if (coords.length === 1) {
      mapInstance.flyTo({ center: coords[0], zoom: 14, duration: 1200 });
    } else {
      const bounds = coords.reduce(
        (b, c) => b.extend(c as mapboxgl.LngLatLike),
        new mapboxgl.LngLatBounds(coords[0], coords[0])
      );
      mapInstance.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: 60, right: 60 },
        maxZoom: 14,
        duration: 1200,
      });
    }

    setPendingDrawMode(transportMode || "driving");
  };

  // Delete a stop with 5-second Undo toast!
  const handleDeleteTrack = (dayIndex: number, trackIndex: number) => {
    const target = tracks[dayIndex]?.markers?.[trackIndex];
    if (!target) return;

    const snapshot = _.cloneDeep(tracks);
    const newTracks = _.cloneDeep(tracks);
    newTracks[dayIndex].markers.splice(trackIndex, 1);
    setTracks(newTracks);
    setHasUnsavedChanges(true);

    toast.info(
      language === "zh" ? `已移除「${target.title}」` : `Removed "${target.title}"`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => setTracks(snapshot),
        duration: 5000,
      }
    );
  };

  // Move a stop to another day with 5-second Undo toast
  const handleMoveTrackToDay = (fromDayIndex: number, trackIndex: number, toDayIndex: number) => {
    if (fromDayIndex === toDayIndex) return;
    const item = tracks[fromDayIndex]?.markers?.[trackIndex];
    const targetDay = tracks[toDayIndex];
    if (!item || !targetDay) return;

    const snapshot = _.cloneDeep(tracks);
    const newTracks = _.cloneDeep(tracks);
    const [moved] = newTracks[fromDayIndex].markers.splice(trackIndex, 1);
    if (!Array.isArray(newTracks[toDayIndex].markers)) newTracks[toDayIndex].markers = [];
    newTracks[toDayIndex].markers.push(moved);
    setTracks(newTracks);
    setHasUnsavedChanges(true);

    toast.success(
      language === "zh"
        ? `已将「${item.title}」移至 ${targetDay.dayText}`
        : `Moved "${item.title}" to ${targetDay.dayText}`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => setTracks(snapshot),
        duration: 5000,
      }
    );
  };

  // Smart TSP route order optimization for the selected day
  const handleOptimizeDay = (dayIndex: number) => {
    const dayMarkers = tracks[dayIndex]?.markers;
    if (!Array.isArray(dayMarkers) || dayMarkers.length < 3) return;

    const beforeKm = pathTotalKm(dayMarkers);
    const optimized = optimizeStopsOrder(dayMarkers);
    const afterKm = pathTotalKm(optimized);

    const sameOrder = optimized.every((m, idx) => m === dayMarkers[idx]);
    if (sameOrder) {
      toast.info(
        language === "zh"
          ? "当前顺序已经是较优路线，无需调整 ✨"
          : "Current order is already optimal ✨"
      );
      return;
    }

    const snapshot = _.cloneDeep(tracks);
    const newTracks = _.cloneDeep(tracks);
    newTracks[dayIndex].markers = optimized;
    setTracks(newTracks);
    setHasUnsavedChanges(true);

    const savedKm = Math.max(0, beforeKm - afterKm).toFixed(1);
    toast.success(
      language === "zh"
        ? `已优化当天顺序，预计减少绕路约 ${savedKm} km`
        : `Optimized stop order (~${savedKm} km shorter)`,
      {
        actionLabel: language === "zh" ? "撤销" : "Undo",
        onAction: () => setTracks(snapshot),
        duration: 6000,
      }
    );
    setPendingDrawMode(transportMode || "driving");
  };

  // Fit map bounds to currently visible markers
  const handleFitView = () => {
    if (!mapInstance) return;
    const coords: [number, number][] = [];
    tracks.forEach((day, idx) => {
      if (!showAllDaysOnMap && idx !== currentDayIndex) return;
      day.markers?.forEach((m: any) => {
        const lng = parseFloat(m?.location?.lng);
        const lat = parseFloat(m?.location?.lat);
        if (!Number.isNaN(lng) && !Number.isNaN(lat)) coords.push([lng, lat]);
      });
    });
    if (coords.length === 0) return;
    if (coords.length === 1) {
      mapInstance.flyTo({ center: coords[0], zoom: 14, duration: 900 });
    } else {
      const bounds = coords.reduce(
        (b, c) => b.extend(c as mapboxgl.LngLatLike),
        new mapboxgl.LngLatBounds(coords[0], coords[0])
      );
      mapInstance.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: 60, right: 60 },
        maxZoom: 14,
        duration: 900,
      });
    }
  };

  if (isLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center p-6 bg-white/90 backdrop-blur-sm rounded-2xl shadow-xl max-w-md mx-4">
          <div className="text-2xl font-semibold text-gray-700 mb-4">
            {t.verifyingLoginStatus}
          </div>
          <div className="relative inline-flex">
            <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
            <div className="relative animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-600"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center p-8 bg-white rounded-2xl shadow-2xl max-w-md mx-4 border border-purple-100">
          <div className="text-6xl mb-6">🔒</div>
          <h1 className="text-3xl font-bold text-gray-800 mb-4">{t.loginRequired}</h1>
          <p className="text-gray-600 mb-6">{t.needToLogin}</p>
          <Link href="/login" className="block w-full sm:w-auto">
            <Button className="w-full sm:w-auto bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white px-8 py-3 rounded-xl font-semibold transition-all duration-300 border-0 shadow-lg active:scale-95">
              {t.goToLogin}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("w-full h-full flex flex-col overflow-hidden")}>
      <CreateMarkerDialog
        onOpenChange={setOpenCreateMarkerDialog}
        open={createMarkerDialogIsOpen}
        setCreateMarkerDialogDisplayStatus={setOpenCreateMarkerDialog}
        onconfirm={handleMarkerDialogConfirm}
        mode={dialogPreset.mode}
        initialTitle={dialogPreset.title}
        initialDescription={dialogPreset.description}
        initialType={dialogPreset.type}
      />

      {/* Mobile Toggle Buttons */}
      <div className="md:hidden flex bg-white border-b border-gray-200 px-3 py-2 gap-2 flex-shrink-0">
        <button
          onClick={() => setIsMobileView("tracks")}
          className={cn(
            "flex-1 min-h-[42px] px-4 rounded-xl font-semibold text-sm transition-all duration-200 active:scale-95",
            isMobileView === "tracks"
              ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-md shadow-purple-500/25"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          )}
        >
          {t.itineraryPlanning}
        </button>
        <button
          onClick={() => setIsMobileView("map")}
          className={cn(
            "flex-1 min-h-[42px] px-4 rounded-xl font-semibold text-sm transition-all duration-200 active:scale-95",
            isMobileView === "map"
              ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-md shadow-purple-500/25"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          )}
        >
          {t.mapView}
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 flex md:flex-row overflow-hidden">
        {/* Travel Tracks Panel */}
        <div
          className={cn(
            "md:block md:flex-shrink-0 overflow-hidden",
            isMobileView === "tracks" ? "flex-1" : "hidden"
          )}
        >
          <TravelTracks
            createTracksPath={createTracksPath}
            createAllTracksPath={createAllTracksPath}
            isRouting={isRouting}
            routeLegStats={routeLegStats}
            tracks={tracks}
            onTracksChange={handleTracksChange}
            onDeleteTrack={handleDeleteTrack}
            onEditTrack={handleEditTrack}
            onMoveTrackToDay={handleMoveTrackToDay}
            onOptimizeDay={handleOptimizeDay}
            currentDayIndex={currentDayIndex}
            onDaySelect={(idx) => {
              setCurrentDayIndex(idx);
              setActiveMarkerKey(null);
            }}
            activeMarkerKey={activeMarkerKey}
            onSelectMarker={(dayIdx, trackIdx) => setActiveMarkerKey(`${dayIdx}-${trackIdx}`)}
            onHoverMarker={setHoveredMarkerKey}
            hasUnsavedChanges={hasUnsavedChanges}
            onMarkSaved={() => setHasUnsavedChanges(false)}
            transportMode={transportMode}
            onTransportModeChange={setTransportMode}
            currentPacket={currentPacket}
            onPacketUpdate={handlePacketUpdate}
            packetName={packetName}
            packetDescription={packetDescription}
            onPacketNameChange={(name) => {
              setPacketName(name);
              setHasUnsavedChanges(true);
            }}
            onPacketDescriptionChange={(desc) => {
              setPacketDescription(desc);
              setHasUnsavedChanges(true);
            }}
          />
        </div>

        {/* Map Panel */}
        <div
          className={cn(
            "md:flex-1 overflow-hidden relative",
            isMobileView === "map" ? "flex-1" : "hidden"
          )}
        >
          <MapboxMap
            className="w-full h-full"
            onAddOneMarker={onAddOneMarker}
            onLoadMap={onLoadMap}
            createMarkerDialogIsOpen={createMarkerDialogIsOpen}
            openCreateMarkerDialog={openCreateMarkerDialogHandle}
            autoGeolocate={!packetId}
            onSelectSearchPlace={handleSelectSearchPlace}
          />

          {/* Bottom-left Map Controls: Day Focus Toggle + Fit View */}
          <div className="absolute bottom-6 left-4 z-30 flex items-center gap-2">
            {tracks.length > 1 && (
              <div className="flex items-center bg-white/95 backdrop-blur-md rounded-full p-1 shadow-lg border border-purple-100 text-xs font-medium">
                <button
                  onClick={() => setShowAllDaysOnMap(false)}
                  className={cn(
                    "px-3 py-1.5 rounded-full transition-all",
                    !showAllDaysOnMap
                      ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  {language === "zh" ? `仅看第${currentDayIndex + 1}天` : `Day ${currentDayIndex + 1} Only`}
                </button>
                <button
                  onClick={() => setShowAllDaysOnMap(true)}
                  className={cn(
                    "px-3 py-1.5 rounded-full transition-all",
                    showAllDaysOnMap
                      ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  {language === "zh" ? `全部 ${tracks.length} 天` : `All ${tracks.length} Days`}
                </button>
              </div>
            )}
            {tracks.some((d) => (d.markers?.length || 0) > 0) && (
              <button
                onClick={handleFitView}
                className="h-9 px-3 rounded-full bg-white/95 backdrop-blur-md shadow-lg border border-purple-100 text-gray-700 hover:text-purple-700 hover:bg-purple-50 flex items-center gap-1.5 text-xs font-medium transition"
                title={language === "zh" ? "一键居中显示全部标记" : "Fit all markers in view"}
              >
                <Crosshair className="w-3.5 h-3.5 text-purple-500" />
                <span className="hidden sm:inline">{language === "zh" ? "居中" : "Fit"}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* AI Route Planner */}
      <AiPlanner
        packetId={packetId}
        onApplyRoute={handleApplyAiRoute}
        currentTracksCount={tracks.reduce((acc, d) => acc + (d.markers?.length || 0), 0)}
        currentItinerary={tracks}
        defaultOpen={openAiFromQuery}
      />
    </div>
  );
};

const LoadingFallback = () => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  return (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-50 via-pink-50 to-blue-50">
      <div className="text-center">
        <div className="text-2xl font-semibold text-gray-700 mb-4">
          {t.loadingTravelPlan}
        </div>
        <div className="relative inline-flex">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
          <div className="relative animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-600"></div>
        </div>
      </div>
    </div>
  );
};

const TravelPlan = () => {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <TravelPlanWithSearchParams />
    </Suspense>
  );
};

export default TravelPlan;
