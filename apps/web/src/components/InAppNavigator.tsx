"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import { API_BASE_URL } from "@/lib/http";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TravelModeIcon } from "@/components/TravelModeIcon";
import { requestCompassPermission } from "@/lib/compass";
import { useScreenWakeLock } from "@/lib/useScreenWakeLock";
import {
  Navigation,
  Volume2,
  VolumeX,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Loader2,
  Compass,
  Flag,
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Undo2,
  Stamp,
} from "lucide-react";

export interface NavDestination {
  title: string;
  lng: number;
  lat: number;
  /** Set for a stop of a route, so arriving can offer its stamp */
  stopId?: string;
}

export { requestCompassPermission };

interface NavStep {
  instruction: string;
  distance: number; // meters
  duration: number; // seconds
  maneuverLocation?: [number, number]; // [lng, lat]
  type?: string; // turn / depart / arrive / subway / bus / walk
  modifier?: string; // left / right / straight / uturn
}

interface Props {
  mapInstance: mapboxgl.Map | null;
  destination: NavDestination | null;
  initialMode?: "walking" | "driving" | "cycling" | "transit";
  onClose: () => void;
  /** Shown on arrival: stamp the stop as visited. Left out where stamps are not available. */
  onStamp?: () => void;
  stamped?: boolean;
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((b[0] - a[0]) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computeBearing(from: [number, number], to: [number, number]): number {
  const lat1 = (from[1] * Math.PI) / 180;
  const lat2 = (to[1] * Math.PI) / 180;
  const dLng = ((to[0] - from[0]) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function formatDist(m: number, lang: string): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} ${lang === "zh" ? "米" : "m"}`;
  return `${(m / 1000).toFixed(1)} ${lang === "zh" ? "公里" : "km"}`;
}

function formatEta(seconds: number, lang: string): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  const arrival = new Date(Date.now() + seconds * 1000);
  const hh = String(arrival.getHours()).padStart(2, "0");
  const mm = String(arrival.getMinutes()).padStart(2, "0");
  if (mins < 60) {
    return lang === "zh" ? `${mins} 分钟 · 预计 ${hh}:${mm} 到达` : `${mins} min · ETA ${hh}:${mm}`;
  }
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return lang === "zh"
    ? `${h} 小时${rem > 0 ? ` ${rem} 分` : ""} · 预计 ${hh}:${mm} 到达`
    : `${h}h${rem > 0 ? ` ${rem}m` : ""} · ETA ${hh}:${mm}`;
}

function ManeuverIcon({ step, className }: { step?: NavStep; className?: string }) {
  if (step && (step.type === "subway" || step.type === "bus" || step.type === "walk")) {
    return <TravelModeIcon mode={step.type} className={className} />;
  }
  const mod = (step?.modifier || "").toLowerCase();
  let Icon = ArrowUp;
  if (!step) Icon = Navigation;
  else if (step.type === "arrive") Icon = Flag;
  else if (mod.includes("left")) Icon = CornerUpLeft;
  else if (mod.includes("right")) Icon = CornerUpRight;
  else if (mod.includes("uturn")) Icon = Undo2;
  return <Icon aria-hidden="true" className={className} />;
}

const NAV_SOURCE_ID = "planpingo-active-nav-route";
const NAV_CASING_ID = "planpingo-active-nav-casing";
const NAV_LINE_ID = "planpingo-active-nav-line";

export const InAppNavigator: React.FC<Props> = ({
  mapInstance,
  destination,
  initialMode = "walking",
  onClose,
  onStamp,
  stamped = false,
}) => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [mode, setMode] = useState<"walking" | "driving" | "cycling" | "transit">(initialMode);
  const [loading, setLoading] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [showSteps, setShowSteps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"locating" | "tracking" | "fallback">("locating");

  const [steps, setSteps] = useState<NavStep[]>([]);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [totalDistance, setTotalDistance] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [distanceToNext, setDistanceToNext] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState<number | null>(null);
  const [isFollowing, setIsFollowing] = useState(true);
  const [compassActive, setCompassActive] = useState(false);
  const [needsCompassPerm, setNeedsCompassPerm] = useState(false);
  const [arrived, setArrived] = useState(false);

  const userPosRef = useRef<[number, number] | null>(null);
  const prevPosRef = useRef<[number, number] | null>(null);
  const headingRef = useRef<number>(0);
  const lastCompassCamSyncRef = useRef<number>(0);
  const isFollowingRef = useRef<boolean>(true);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const transitMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const watchIdRef = useRef<number | null>(null);
  const lastSpokenRef = useRef<string>("");
  const stepsRef = useRef<NavStep[]>([]);
  const currentStepIdxRef = useRef<number>(0);

  stepsRef.current = steps;
  currentStepIdxRef.current = currentStepIdx;
  isFollowingRef.current = isFollowing;

  const speak = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (!text || text === lastSpokenRef.current) return;
      lastSpokenRef.current = text;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = language === "zh" ? "zh-CN" : "en-US";
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore speech synthesis errors on restricted browsers
      }
    },
    [voiceEnabled, language]
  );

  const clearNavLayers = useCallback(() => {
    transitMarkersRef.current.forEach((m) => {
      try {
        m.remove();
      } catch {
        // ignore
      }
    });
    transitMarkersRef.current = [];

    if (!mapInstance) return;
    try {
      const style = mapInstance.getStyle();
      const layers = style?.layers || [];
      layers.forEach((l: any) => {
        if (l.id.startsWith("planpingo-active-nav-")) {
          if (mapInstance.getLayer(l.id)) mapInstance.removeLayer(l.id);
        }
      });
      const sources = style?.sources || {};
      Object.keys(sources).forEach((sid) => {
        if (sid.startsWith("planpingo-active-nav-")) {
          if (mapInstance.getSource(sid)) mapInstance.removeSource(sid);
        }
      });
    } catch {
      // ignore
    }
  }, [mapInstance]);

  // Draw multi-segment transit route (dashed gray for walking, solid violet for subway, solid sky-blue for bus) + station badges
  const drawTransitSegments = useCallback(
    (
      segments: Array<{
        type: "walk" | "subway" | "bus" | "railway";
        line?: string;
        from?: string;
        to?: string;
        stops?: number;
        fromLocation?: [number, number];
        toLocation?: [number, number];
        coordinates: Array<[number, number]>;
      }>
    ) => {
      if (!mapInstance || !Array.isArray(segments) || segments.length === 0) return;
      clearNavLayers();

      const addStationPin = (
        lngLat: [number, number],
        segType: "subway" | "bus" | "railway",
        action: "board" | "alight",
        stationName: string,
        lineName?: string,
        stops?: number
      ) => {
        const bg =
          segType === "subway" ? "#7C3AED" : segType === "bus" ? "#0EA5E9" : "#F59E0B";
        const iconSvg =
          segType === "subway"
            ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16"/><path d="M12 3v8"/><circle cx="8" cy="15" r="1"/><circle cx="16" cy="15" r="1"/><path d="m8 18-2 3"/><path d="m16 18 2 3"/></svg>`
            : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>`;

        const actionLabel =
          action === "board"
            ? language === "zh"
              ? "上车"
              : "Board"
            : language === "zh"
            ? "下车"
            : "Exit";

        const el = document.createElement("div");
        el.style.cursor = "pointer";
        el.style.zIndex = "35";

        const container = document.createElement("div");
        container.style.cssText = "display:flex;flex-direction:column;align-items:center;";

        const pill = document.createElement("div");
        pill.style.cssText = `display:flex;align-items:center;gap:5px;background:${bg};color:#fff;padding:4px 9px;border-radius:9999px;border:2px solid #fff;box-shadow:0 3px 10px rgba(15,23,42,0.28);white-space:nowrap;font-size:11px;font-weight:700;`;

        const iconSpan = document.createElement("span");
        iconSpan.style.cssText = "display:inline-flex;align-items:center;";
        iconSpan.innerHTML = iconSvg; // static hardcoded SVG only

        const textSpan = document.createElement("span");
        textSpan.textContent = `${actionLabel}·${stationName}`;

        pill.appendChild(iconSpan);
        pill.appendChild(textSpan);
        container.appendChild(pill);

        if (action === "board" && lineName) {
          const lineBadge = document.createElement("div");
          lineBadge.style.cssText =
            "margin-top:2px;background:rgba(17,24,39,0.88);color:#fff;padding:1px 7px;border-radius:9999px;font-size:10px;font-weight:600;white-space:nowrap;";
          lineBadge.textContent = `${lineName}${stops ? ` · ${stops}${language === "zh" ? "站" : " stops"}` : ""}`;
          container.appendChild(lineBadge);
        }

        const caret = document.createElement("div");
        caret.style.cssText = `width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${bg};margin-top:-1px;`;
        container.appendChild(caret);

        el.appendChild(container);
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          setIsFollowing(false);
          mapInstance.flyTo({ center: lngLat, zoom: 16.5, duration: 600 });
        });

        const marker = new mapboxgl.Marker({ element: el, anchor: "bottom" })
          .setLngLat(lngLat)
          .addTo(mapInstance);
        transitMarkersRef.current.push(marker);
      };

      segments.forEach((seg, idx) => {
        if (!Array.isArray(seg.coordinates) || seg.coordinates.length < 2) return;
        const srcId = `planpingo-active-nav-seg-${idx}`;
        const casingId = `planpingo-active-nav-seg-casing-${idx}`;
        const lineId = `planpingo-active-nav-seg-line-${idx}`;
        const isWalk = seg.type === "walk";
        const color =
          seg.type === "subway"
            ? "#7C3AED"
            : seg.type === "bus"
            ? "#0EA5E9"
            : seg.type === "railway"
            ? "#F59E0B"
            : "#64748B";

        try {
          mapInstance.addSource(srcId, {
            type: "geojson",
            data: {
              type: "Feature",
              properties: {},
              geometry: { type: "LineString", coordinates: seg.coordinates },
            },
          });
          mapInstance.addLayer({
            id: casingId,
            type: "line",
            source: srcId,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": "#ffffff",
              "line-width": isWalk ? 7 : 10,
              "line-opacity": 0.9,
            },
          });
          mapInstance.addLayer({
            id: lineId,
            type: "line",
            source: srcId,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": color,
              "line-width": isWalk ? 4 : 6.5,
              "line-opacity": 0.95,
              ...(isWalk ? { "line-dasharray": [1.5, 1.5] } : {}),
            },
          });
        } catch (err) {
          console.warn("Failed to draw transit segment:", idx, err);
        }

        // Place boarding & alighting station pins for subway/bus/railway segments
        if (seg.type !== "walk") {
          if (seg.fromLocation && seg.from) {
            addStationPin(seg.fromLocation, seg.type, "board", seg.from, seg.line, seg.stops);
          }
          if (seg.toLocation && seg.to) {
            addStationPin(seg.toLocation, seg.type, "alight", seg.to);
          }
        }
      });
    },
    [mapInstance, clearNavLayers, language]
  );

  const drawNavGeometry = useCallback(
    (geometry: any, isTransit: boolean) => {
      if (!mapInstance || !geometry) return;
      clearNavLayers();
      try {
        mapInstance.addSource(NAV_SOURCE_ID, {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry },
        });
        mapInstance.addLayer({
          id: NAV_CASING_ID,
          type: "line",
          source: NAV_SOURCE_ID,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#ffffff", "line-width": 10, "line-opacity": 0.9 },
        });
        mapInstance.addLayer({
          id: NAV_LINE_ID,
          type: "line",
          source: NAV_SOURCE_ID,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#10B981",
            "line-width": 6,
            "line-opacity": 0.95,
            ...(isTransit ? { "line-dasharray": [2, 1.2] } : {}),
          },
        });
      } catch (e) {
        console.warn("Failed to draw nav geometry:", e);
      }
    },
    [mapInstance, clearNavLayers]
  );

  const updateUserPuck = useCallback(
    (lngLat: [number, number], heading?: number | null, forceFollow = false) => {
      if (!mapInstance) return;

      // Determine best bearing: GPS heading -> movement vector -> keep current
      let nextBearing = headingRef.current;
      if (typeof heading === "number" && !Number.isNaN(heading) && heading >= 0) {
        nextBearing = heading;
      } else if (prevPosRef.current && haversineMeters(prevPosRef.current, lngLat) >= 3) {
        nextBearing = computeBearing(prevPosRef.current, lngLat);
      }
      headingRef.current = nextBearing;
      prevPosRef.current = lngLat;

      if (!userMarkerRef.current) {
        // 3D flat-on-road directional navigation arrow + forward vision cone
        const el = document.createElement("div");
        el.innerHTML = `
          <div style="position:relative;width:54px;height:54px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
            <svg width="54" height="54" viewBox="0 0 54 54" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <radialGradient id="ppgNavBeam" cx="50%" cy="62%" r="50%">
                  <stop offset="0%" stop-color="#10B981" stop-opacity="0.55"/>
                  <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
                </radialGradient>
              </defs>
              <path d="M27 3 L48 30 A24 24 0 0 1 6 30 Z" fill="url(#ppgNavBeam)"/>
              <circle cx="27" cy="31" r="15" fill="rgba(16,185,129,0.22)"/>
              <path d="M27 11 L39 39 L27 33 L15 39 Z" fill="#10B981" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>
            </svg>
          </div>
        `;
        userMarkerRef.current = new mapboxgl.Marker({
          element: el,
          anchor: "center",
          rotationAlignment: "map",
          pitchAlignment: "map",
        })
          .setLngLat(lngLat)
          .setRotation(nextBearing)
          .addTo(mapInstance);
      } else {
        userMarkerRef.current.setLngLat(lngLat);
        userMarkerRef.current.setRotation(nextBearing);
      }

      // Third-person camera: arrow sits in lower 1/3 so 2/3 of screen shows the road ahead
      if (forceFollow || isFollowingRef.current) {
        mapInstance.easeTo({
          center: lngLat,
          zoom: 17,
          pitch: 60,
          bearing: nextBearing,
          padding: { top: 220, bottom: 30, left: 0, right: 0 },
          duration: 700,
        });
      }
    },
    [mapInstance]
  );

  const calculateRoute = useCallback(
    async (origin: [number, number], navMode: "walking" | "driving" | "cycling" | "transit") => {
      if (!destination) return;
      setLoading(true);
      setArrived(false);
      setCurrentStepIdx(0);
      lastSpokenRef.current = "";

      try {
        if (navMode === "transit") {
          const resp = await fetch(`${API_BASE_URL}/api/route/transit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              origin: { lng: origin[0], lat: origin[1] },
              destination: { lng: destination.lng, lat: destination.lat },
            }),
          });
          const res = await resp.json();
          if (res?.success && res?.data) {
            const td = res.data;
            const parsedSteps: NavStep[] = (td.steps || []).map((s: any) => ({
              instruction: s.text,
              distance: s.distance || 0,
              duration: s.duration || 0,
              maneuverLocation: s.fromLocation || s.toLocation,
              type: s.type,
            }));
            parsedSteps.push({
              instruction:
                language === "zh"
                  ? `到达目的地：${destination.title}`
                  : `Arrive at ${destination.title}`,
              distance: 0,
              duration: 0,
              maneuverLocation: [destination.lng, destination.lat],
              type: "arrive",
            });
            setSteps(parsedSteps);
            setTotalDistance(td.distance || 0);
            setTotalDuration(td.duration || 0);
            if (Array.isArray(td.segments) && td.segments.length > 0) {
              drawTransitSegments(td.segments);
            } else {
              drawNavGeometry(td.geometry, true);
            }
            const firstCoords = td.geometry?.coordinates;
            if (Array.isArray(firstCoords) && firstCoords.length >= 2) {
              const initBearing = computeBearing(firstCoords[0], firstCoords[1]);
              updateUserPuck(origin, initBearing, true);
            }
            if (parsedSteps[0]) {
              speak(
                language === "zh"
                  ? `开始公交导航前往${destination.title}。${parsedSteps[0].instruction}`
                  : `Starting transit navigation to ${destination.title}. ${parsedSteps[0].instruction}`
              );
            }
            return;
          }
          toast.info(
            language === "zh"
              ? "当前区域暂无公交方案，已自动切换为步行导航"
              : "No transit route found, switching to walking"
          );
          setMode("walking");
          return;
        }

        // Mapbox Directions API with full turn-by-turn steps
        const lang = language === "zh" ? "zh-Hans" : "en";
        const waypoints = `${origin[0]},${origin[1]};${destination.lng},${destination.lat}`;
        const url = `https://api.mapbox.com/directions/v5/mapbox/${navMode}/${waypoints}?geometries=geojson&steps=true&language=${lang}&access_token=${process.env.NEXT_PUBLIC_MAPBOX_TOKEN}`;
        const resp = await fetch(url);
        const data = await resp.json();
        const route = data?.routes?.[0];
        if (!route) {
          toast.error(language === "zh" ? "暂时无法规划到达该点的路线" : "Could not calculate route");
          return;
        }

        const leg = route.legs?.[0];
        const parsedSteps: NavStep[] = (leg?.steps || []).map((st: any) => ({
          instruction: st.maneuver?.instruction || "",
          distance: st.distance || 0,
          duration: st.duration || 0,
          maneuverLocation: st.maneuver?.location,
          type: st.maneuver?.type,
          modifier: st.maneuver?.modifier,
        }));

        setSteps(parsedSteps);
        setTotalDistance(route.distance || 0);
        setTotalDuration(route.duration || 0);
        setDistanceToNext(parsedSteps[0]?.distance ?? null);
        drawNavGeometry(route.geometry, false);

        // Immediately snap 3rd-person camera to face the initial road direction
        const routeCoords = route.geometry?.coordinates;
        if (Array.isArray(routeCoords) && routeCoords.length >= 2) {
          const initBearing = computeBearing(routeCoords[0], routeCoords[1]);
          updateUserPuck(origin, initBearing, true);
        }

        if (parsedSteps[0]?.instruction) {
          speak(
            language === "zh"
              ? `开始导航前往${destination.title}，全程${formatDist(route.distance || 0, "zh")}。${parsedSteps[0].instruction}`
              : `Starting navigation to ${destination.title}. ${parsedSteps[0].instruction}`
          );
        }
      } catch (err) {
        console.error("Navigation route error:", err);
        toast.error(language === "zh" ? "路线规划失败，请稍后重试" : "Failed to plan navigation route");
      } finally {
        setLoading(false);
      }
    },
    [destination, language, drawNavGeometry, speak]
  );

  // Real-time mobile compass (iOS webkitCompassHeading + Android deviceorientationabsolute)
  useEffect(() => {
    if (!destination || !mapInstance || typeof window === "undefined") return;

    const DOE = window.DeviceOrientationEvent as any;
    const requiresIOSPerm = Boolean(DOE && typeof DOE.requestPermission === "function");

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const anyE = e as any;
      let compassHeading: number | null = null;
      if (typeof anyE.webkitCompassHeading === "number" && !Number.isNaN(anyE.webkitCompassHeading)) {
        // iOS Safari gives true magnetic compass heading directly (0 = North, 90 = East)
        compassHeading = anyE.webkitCompassHeading;
      } else if (typeof e.alpha === "number" && !Number.isNaN(e.alpha)) {
        // Android / standard absolute orientation
        compassHeading = (360 - e.alpha) % 360;
      }

      if (compassHeading === null) return;

      setCompassActive(true);
      setNeedsCompassPerm(false);

      // Smooth angle wrap-around to prevent 359° -> 1° jitter
      const prev = headingRef.current;
      let diff = ((compassHeading - prev + 540) % 360) - 180;
      if (Math.abs(diff) < 1.5) return; // ignore micro sensor noise
      const smoothed = (prev + diff * 0.45 + 360) % 360;
      headingRef.current = smoothed;

      if (userMarkerRef.current) {
        userMarkerRef.current.setRotation(smoothed);
      }

      // Smoothly rotate 3D camera bearing in follow mode (throttled to ~120ms for 60fps fluidity)
      const now = Date.now();
      if (isFollowingRef.current && now - lastCompassCamSyncRef.current > 120) {
        lastCompassCamSyncRef.current = now;
        try {
          mapInstance.easeTo({
            bearing: smoothed,
            duration: 180,
          });
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
    window.addEventListener("deviceorientation", handleOrientation as EventListener, true);

    // If on iOS and no compass events arrive within 800ms, show 1-tap "Enable Compass" button
    const permCheckTimer = requiresIOSPerm
      ? setTimeout(() => {
          setNeedsCompassPerm((prev) => (!compassActive ? true : prev));
        }, 800)
      : null;

    return () => {
      if (permCheckTimer) clearTimeout(permCheckTimer);
      window.removeEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
      window.removeEventListener("deviceorientation", handleOrientation as EventListener, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, mapInstance]);

  const handleEnableCompass = async () => {
    const status = await requestCompassPermission();
    if (status === "granted") {
      setNeedsCompassPerm(false);
      setCompassActive(true);
      toast.success(language === "zh" ? "罗盘已开启，旋转手机即可同步朝向" : "Compass enabled!");
    } else {
      toast.error(
        language === "zh"
          ? "请在系统设置中允许 Safari 访问动作与方向权限"
          : "Please allow Motion & Orientation access in Settings"
      );
    }
  };

  // Start live GPS tracking when destination opens
  useEffect(() => {
    if (!destination || !mapInstance) return;

    let hasInitialRoute = false;

    const handleDragStart = () => {
      setIsFollowing(false);
    };
    mapInstance.on("dragstart", handleDragStart);

    const handlePosition = (pos: GeolocationPosition) => {
      const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
      userPosRef.current = coords;
      setGpsStatus("tracking");
      if (typeof pos.coords.speed === "number" && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0) {
        setSpeedKmh(Math.round(pos.coords.speed * 3.6));
      }
      updateUserPuck(coords, pos.coords.heading);

      if (!hasInitialRoute) {
        hasInitialRoute = true;
        calculateRoute(coords, mode);
        return;
      }

      // Live remaining distance update
      const distToDest = haversineMeters(coords, [destination.lng, destination.lat]);
      if (distToDest < 30) {
        setArrived(true);
        setTotalDistance(0);
        speak(
          language === "zh"
            ? `你已到达目的地${destination.title}附近，本次导航结束`
            : `You have arrived at ${destination.title}`
        );
        return;
      }

      // Advance step if within 25m of next maneuver
      const curSteps = stepsRef.current;
      const idx = currentStepIdxRef.current;
      const nextStep = curSteps[idx + 1];
      if (nextStep?.maneuverLocation) {
        const d = haversineMeters(coords, nextStep.maneuverLocation);
        setDistanceToNext(d);
        if (d < 25 && idx + 1 < curSteps.length) {
          const newIdx = idx + 1;
          setCurrentStepIdx(newIdx);
          if (curSteps[newIdx]?.instruction) {
            speak(curSteps[newIdx].instruction);
          }
        }
      }
    };

    const handleGpsError = () => {
      setGpsStatus("fallback");
      if (!hasInitialRoute) {
        hasInitialRoute = true;
        // Fallback to current map center as starting point so user can still preview route
        const c = mapInstance.getCenter();
        const fallbackCoords: [number, number] = [c.lng, c.lat];
        userPosRef.current = fallbackCoords;
        calculateRoute(fallbackCoords, mode);
        toast.info(
          language === "zh"
            ? "未获取到定位权限，已以当前地图中心作为起点规划导航"
            : "GPS unavailable; routing from current map center"
        );
      }
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, handleGpsError, {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      });
    } else {
      handleGpsError();
    }

    return () => {
      mapInstance.off("dragstart", handleDragStart);
      if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      clearNavLayers();
      try {
        mapInstance.easeTo({
          pitch: 0,
          bearing: 0,
          padding: { top: 0, bottom: 0, left: 0, right: 0 },
          duration: 500,
        });
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, mapInstance]);

  // Keep the phone awake until the traveller arrives or leaves navigation
  useScreenWakeLock(Boolean(destination) && !arrived);

  // Phones hand the whole screen to the map: CSS hides every [data-nav-hide] block meanwhile
  useEffect(() => {
    if (!destination || !mapInstance) return;
    const resizeMap = () => {
      try {
        mapInstance.resize();
      } catch {
        // The map is gone when the page closes during navigation
      }
    };
    document.documentElement.dataset.navigating = "true";
    resizeMap();
    return () => {
      delete document.documentElement.dataset.navigating;
      requestAnimationFrame(resizeMap);
    };
  }, [destination, mapInstance]);

  // Recalculate when user switches transport mode inside navigator
  const handleModeSwitch = (nextMode: "walking" | "driving" | "cycling" | "transit") => {
    setMode(nextMode);
    if (userPosRef.current) {
      calculateRoute(userPosRef.current, nextMode);
    }
  };

  if (!destination) return null;

  const activeStep = steps[currentStepIdx];
  const voiceLabel = voiceEnabled
    ? language === "zh"
      ? "关闭语音播报"
      : "Mute voice"
    : language === "zh"
    ? "打开语音播报"
    : "Enable voice";

  return (
    <div className="absolute top-3 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[440px] z-50 animate-in fade-in slide-in-from-top-3 duration-200 motion-reduce:slide-in-from-top-0">
      {/* Main Turn-by-Turn HUD Banner */}
      <div className="j-paper rounded-card border-2 border-ink text-ink shadow-lift overflow-hidden">
        <div className="p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-control bg-mint-button border-[1.5px] border-ink text-ink flex items-center justify-center flex-shrink-0">
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : arrived ? (
                  <Flag className="w-5 h-5" />
                ) : (
                  <ManeuverIcon step={activeStep} className="w-6 h-6" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-micro text-ink-muted font-medium truncate">
                  {language === "zh" ? `导航前往：${destination.title}` : `To: ${destination.title}`}
                  {gpsStatus === "tracking" && (
                    <span className="ml-1.5 inline-flex items-center gap-1 text-micro bg-mint/15 text-mint-deep font-semibold px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-mint-deep" aria-hidden="true" />
                      GPS
                    </span>
                  )}
                </p>
                <p className="text-sm sm:text-base font-bold leading-snug mt-0.5">
                  {loading
                    ? language === "zh"
                      ? "正在规划实时路线…"
                      : "Calculating route…"
                    : arrived
                    ? language === "zh"
                      ? "已到达目的地附近"
                      : "You have arrived"
                    : activeStep?.instruction ||
                      (language === "zh" ? "沿高亮路线前进" : "Follow highlighted route")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                onClick={() => setVoiceEnabled((v) => !v)}
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-card border-[1.5px] border-ink/25 bg-paper text-ink-soft hover:text-ink hover:bg-butter/25 flex items-center justify-center transition"
                title={voiceLabel}
                aria-label={voiceLabel}
              >
                {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                onClick={onClose}
                aria-label={language === "zh" ? "退出导航" : "Exit navigation"}
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-card border-[1.5px] border-ink/25 bg-paper text-ink-soft hover:text-peach-deep hover:border-peach-deep hover:bg-peach/10 flex items-center justify-center transition"
                title={language === "zh" ? "退出导航" : "Exit navigation"}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Full width, so distance and arrival time stay on one line */}
          {!loading && !arrived && (
            <p className="text-xs text-ink-soft mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular-nums">
              {distanceToNext !== null && mode !== "transit" && (
                <span className="font-round font-semibold text-sm text-ink">{formatDist(distanceToNext, language)}</span>
              )}
              {distanceToNext !== null && mode !== "transit" && <span aria-hidden="true">·</span>}
              <span>
                {language === "zh" ? "全程 " : "Total "}
                {formatDist(totalDistance, language)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatEta(totalDuration, language)}</span>
              {speedKmh !== null && speedKmh > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-ink/[0.07] text-micro font-round font-semibold text-ink">{speedKmh} km/h</span>
              )}
            </p>
          )}

          {/* Mode Switcher + Reroute + Expand Steps */}
          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t-[1.5px] border-dashed border-ink/20">
            <div className="flex flex-1 min-w-0 items-center gap-1 sm:flex-none">
              {(
                [
                  { id: "walking", zh: "步行", en: "Walk" },
                  { id: "driving", zh: "驾车", en: "Drive" },
                  { id: "transit", zh: "公共交通", en: "Transit" },
                  { id: "cycling", zh: "骑行", en: "Cycle" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleModeSwitch(m.id)}
                  aria-label={language === "zh" ? m.zh : m.en}
                  title={language === "zh" ? m.zh : m.en}
                  aria-pressed={mode === m.id}
                  className={cn(
                    "flex-1 min-w-0 max-w-12 h-11 sm:flex-none sm:w-10 sm:h-9 inline-flex items-center justify-center rounded-card border-[1.5px] transition",
                    mode === m.id ? "border-ink bg-butter/40 text-ink" : "border-ink/25 bg-paper text-ink-soft hover:text-ink hover:bg-butter/20"
                  )}
                >
                  <TravelModeIcon mode={m.id} className="w-4 h-4" />
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                onClick={() => userPosRef.current && calculateRoute(userPosRef.current, mode)}
                className="w-11 h-11 sm:w-auto sm:h-9 sm:px-2.5 rounded-card border-[1.5px] border-ink/25 bg-paper text-ink-soft hover:text-ink hover:bg-butter/20 text-xs flex items-center justify-center gap-1 transition"
                title={language === "zh" ? "重新规划" : "Reroute"}
                aria-label={language === "zh" ? "重新规划" : "Reroute"}
              >
                <RotateCcw className="w-4 h-4 sm:w-3 sm:h-3" />
                <span className="hidden sm:inline">{language === "zh" ? "重算" : "Reroute"}</span>
              </button>
              <button
                onClick={() => setShowSteps((v) => !v)}
                aria-expanded={showSteps}
                className="h-11 sm:h-9 px-2.5 rounded-card border-[1.5px] border-ink/25 bg-paper text-ink-soft hover:text-ink hover:bg-butter/20 text-xs flex items-center gap-1 transition"
              >
                <span>
                  {language === "zh" ? `步骤（${steps.length}）` : `Steps (${steps.length})`}
                </span>
                {showSteps ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>

        {/* Expandable Turn-by-Turn Steps Drawer */}
        {showSteps && steps.length > 0 && (
          <div className="bg-paper text-ink max-h-56 overflow-y-auto border-t-[1.5px] border-dashed border-ink/20 divide-y divide-dashed divide-ink/10">
            {steps.map((st, idx) => (
              <div
                key={idx}
                onClick={() => {
                  setCurrentStepIdx(idx);
                  if (st.maneuverLocation && mapInstance) {
                    mapInstance.flyTo({ center: st.maneuverLocation, zoom: 16, duration: 600 });
                  }
                }}
                className={cn(
                  "px-3.5 py-2.5 min-h-11 flex items-center gap-2.5 text-xs cursor-pointer transition",
                  idx === currentStepIdx ? "bg-mint/10 font-semibold text-ink" : "text-ink-soft hover:bg-butter/15"
                )}
              >
                <span className="w-6 h-6 rounded-full bg-mint/15 text-mint-deep flex items-center justify-center flex-shrink-0 text-sm">
                  <ManeuverIcon step={st} className="w-3.5 h-3.5" />
                </span>
                <span className="flex-1 leading-snug">{st.instruction}</span>
                {st.distance > 0 && (
                  <span className="text-micro font-round text-ink-muted flex-shrink-0">
                    {formatDist(st.distance, language)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {needsCompassPerm && !compassActive && (
        <div className="mt-2 flex justify-center">
          <button
            type="button"
            onClick={handleEnableCompass}
            className="j-pill !min-h-11 !px-4 !text-xs !font-semibold shadow-lift"
          >
            <Compass className="w-4 h-4" />
            {language === "zh" ? "开启罗盘" : "Enable compass"}
          </button>
        </div>
      )}

      {/* Recenter / Back to 3rd-Person Follow Pill when user panned the map */}
      {!isFollowing && !arrived && userPosRef.current && (
        <div className="mt-2 flex justify-center">
          <Button
            size="sm"
            onClick={() => {
              setIsFollowing(true);
              if (userPosRef.current) {
                updateUserPuck(userPosRef.current, headingRef.current, true);
              }
            }}
            variant="outline"
            className="h-11 rounded-full shadow-lift px-4 text-xs font-semibold"
          >
            <Navigation className="w-3.5 h-3.5 mr-1.5 fill-mint text-mint-deep" />
            {language === "zh" ? "回到 3D 跟随视角" : "Recenter 3D View"}
          </Button>
        </div>
      )}

      {/* Arrived: stamp the stop, then leave */}
      {arrived && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {onStamp && !stamped && (
            <Button size="sm" onClick={onStamp} className="h-11 rounded-full px-5 text-xs">
              <Stamp className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              {t.stampOnArrival}
            </Button>
          )}
          {onStamp && stamped && (
            <span
              role="status"
              className="inline-flex h-11 items-center gap-1.5 rounded-full border-2 border-mint-deep bg-paper px-4 text-xs font-bold text-mint-deep shadow-lift"
            >
              <Stamp className="w-3.5 h-3.5" aria-hidden="true" />
              {t.stampOnArrivalDone}
            </span>
          )}
          <Button
            size="sm"
            onClick={onClose}
            variant={onStamp && !stamped ? "outline" : "default"}
            className="h-11 rounded-full px-5 text-xs"
          >
            <Navigation className="w-3.5 h-3.5 mr-1.5" />
            {language === "zh" ? "结束本次导航" : "Finish Navigation"}
          </Button>
        </div>
      )}
    </div>
  );
};
