"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type mapboxgl from "mapbox-gl";
import { getMapboxLib } from "@/components/mapbox/lazy";
import { fetchMapboxRoute, fetchTransitRoute, warmMapboxLegs } from "@/components/mapbox/directions";
import { createMarkerIconElement, pressMarker, setMarkerSelected } from "@/lib/placeTypes";
import { getMarkerLabel } from "@/constant";
import { MAP_INK, MAP_PAPER, dayColor, dayInk } from "@/lib/dayColors";
import { dropPin, prefersReducedMotion } from "@/lib/motion";
import { OVERVIEW, type TravelProfile, type ViewerDay, type ViewerLeg, type ViewerStop } from "./types";

const PIN = 40;
const LABEL_H = 18;
const EDGE = 4;
/** The ink casing under every leg; a walking reference keeps it solid so its dashes sit on an ink line */
const CASING_OPACITY = 0.88;

function safeGetStyle(map: mapboxgl.Map | null) {
  if (!map) return null;
  try {
    return map.getStyle() || null;
  } catch {
    return null;
  }
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The pen speeds up leaving a stop and slows arriving at the next one */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

interface PinEntry {
  key: string;
  lngLat: [number, number];
  marker: mapboxgl.Marker;
  el: HTMLElement;
  /** The stamp itself (from createMarkerIconElement): selection colour and the press animation go here */
  icon: HTMLElement;
  label: HTMLElement;
  width: number;
}

/** Map padding that keeps pins clear of the floating controls (style switcher on top, "Whole route" below) */
function fitPadding(map: mapboxgl.Map) {
  const { clientHeight: h, clientWidth: w } = map.getContainer();
  if (h < 240 || w < 240) return 24;
  return { top: 64, bottom: 80, left: 56, right: 56 };
}

interface Options {
  map: mapboxgl.Map | null;
  days: ViewerDay[];
  /** OVERVIEW or a day index */
  selectedDay: number;
  profile: TravelProfile;
  /** `${day}-${stop}` of the open stop: its label always wins a collision */
  activeKey: string | null;
  onSelectStop: (dayIndex: number, stopIndex: number) => void;
  isZh: boolean;
  /** Layer and source id prefix, unique per page */
  prefix: string;
}

/**
 * Draws one route on the shared Mapbox map: numbered place-type stamps, day-coloured legs and leg stats.
 * Legs are an ink-pad line over a warm ink casing (DESIGN.md "地图"), so they read on the light base map
 * and on satellite imagery alike. The open stop's stamp is pressed onto the map and keeps an inked face.
 * Pin labels never overlap each other or other pins: a label that would collide is hidden (the pin
 * keeps its accessible name and shows the label on hover or focus), and labels near the edge slide in.
 *
 * Opening a route, switching days or changing the travel mode draws the scene the way the creator laid it
 * out: pins drop in stop by stop, then each leg is inked onto the map in order. Redrawing the same scene
 * (a new map style, a reload of the map) shows it at once.
 */
export function useRouteMap({ map, days, selectedDay, profile, activeKey, onSelectStop, isZh, prefix }: Options) {
  const [mapLoaded, setMapLoaded] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const [legs, setLegs] = useState<ViewerLeg[]>([]);
  const [routing, setRouting] = useState(false);
  const [overseasNote, setOverseasNote] = useState(false);

  const pinsRef = useRef<PinEntry[]>([]);
  /** The last scene that was drawn with motion; the same scene again is drawn still */
  const sceneRef = useRef<{ days: ViewerDay[]; selectedDay: number; profile: TravelProfile } | null>(null);
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;
  const onSelectRef = useRef(onSelectStop);
  onSelectRef.current = onSelectStop;
  const isZhRef = useRef(isZh);
  isZhRef.current = isZh;

  const isOverview = selectedDay === OVERVIEW;

  // Track load and style changes (switching the map style drops every layer)
  useEffect(() => {
    if (!map) return;
    if (map.loaded() || Boolean(safeGetStyle(map))) setMapLoaded(true);
    const onLoad = () => setMapLoaded(true);
    const onStyleLoad = () => {
      setMapLoaded(true);
      setStyleVersion((v) => v + 1);
    };
    map.on("load", onLoad);
    map.on("style.load", onStyleLoad);
    return () => {
      map.off("load", onLoad);
      map.off("style.load", onStyleLoad);
    };
  }, [map]);

  const layoutLabels = useCallback(() => {
    if (!map) return;
    const pins = pinsRef.current;
    if (pins.length === 0) return;
    const { clientWidth: W, clientHeight: H } = map.getContainer();
    const points = pins.map((p) => map.project(p.lngLat));
    const pinRects: Rect[] = points.map((pt) => ({ x: pt.x - PIN / 2 + 4, y: pt.y - PIN, w: PIN - 8, h: PIN }));
    const order = pins.map((_, i) => i);
    const active = activeKeyRef.current;
    order.sort((a, b) => Number(pins[b].key === active) - Number(pins[a].key === active));

    const placed: Rect[] = [];
    order.forEach((i) => {
      const pin = pins[i];
      const pt = points[i];
      if (!pin.width) pin.width = pin.label.offsetWidth || 80;
      const w = pin.width;
      let x = pt.x - w / 2;
      const shift = Math.min(Math.max(x, EDGE), W - EDGE - w) - x;
      x += shift;
      const rect = { x, y: pt.y + 2, w, h: LABEL_H };
      const offscreen = pt.x < 0 || pt.x > W || rect.y + rect.h > H - EDGE || rect.y < 0;
      const blocked =
        offscreen ||
        placed.some((r) => overlaps(r, rect)) ||
        pinRects.some((r, j) => j !== i && overlaps(r, rect));
      pin.label.style.transform = `translateX(calc(-50% + ${Math.round(shift)}px))`;
      const show = !blocked || pin.key === active;
      pin.label.style.visibility = show ? "visible" : "hidden";
      pin.el.dataset.labelHidden = show ? "" : "1";
      if (show) placed.push(rect);
    });
  }, [map]);

  // Re-run the label layout on every camera move, at most once per frame
  useEffect(() => {
    if (!map) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        layoutLabels();
      });
    };
    map.on("move", schedule);
    map.on("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      map.off("move", schedule);
      map.off("resize", schedule);
    };
  }, [map, layoutLabels]);

  useEffect(() => {
    layoutLabels();
  }, [activeKey, layoutLabels]);

  // The open stop's stamp is pressed down and keeps an inked face; reduced motion keeps only the colour
  const pressedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    pinsRef.current.forEach((p) => setMarkerSelected(p.icon, p.key === activeKey));
    if (activeKey && activeKey !== pressedKeyRef.current) {
      const pin = pinsRef.current.find((p) => p.key === activeKey);
      if (pin) pressMarker(pin.icon);
    }
    pressedKeyRef.current = activeKey;
  }, [activeKey]);

  const visibleStops = useCallback((): ViewerStop[] => {
    if (isOverview) return days.flatMap((d) => d.stops);
    return days[selectedDay]?.stops || [];
  }, [days, selectedDay, isOverview]);

  const fitView = useCallback(() => {
    const lib = getMapboxLib();
    const stops = visibleStops();
    if (!map || !lib || stops.length === 0) return;
    if (stops.length === 1) {
      map.flyTo({ center: [stops[0].lng, stops[0].lat], zoom: 14, duration: 700 });
      return;
    }
    const bounds = new lib.LngLatBounds();
    stops.forEach((s) => bounds.extend([s.lng, s.lat]));
    try {
      map.fitBounds(bounds, { padding: fitPadding(map), maxZoom: 15, duration: 700 });
    } catch {
      // The container can be too small for the padding while the sheet animates
    }
  }, [map, visibleStops]);

  const fitViewRef = useRef(fitView);
  fitViewRef.current = fitView;

  const clearOverlay = useCallback(() => {
    pinsRef.current.forEach((p) => p.marker.remove());
    pinsRef.current = [];
    const style = safeGetStyle(map);
    if (!map || !style) return;
    (style.layers || []).forEach((layer: any) => {
      if (layer.id.startsWith(`${prefix}-`)) {
        try {
          map.removeLayer(layer.id);
        } catch {}
      }
    });
    Object.keys(style.sources || {}).forEach((id) => {
      if (id.startsWith(`${prefix}-`)) {
        try {
          map.removeSource(id);
        } catch {}
      }
    });
  }, [map, prefix]);

  useEffect(() => {
    const lib = getMapboxLib();
    if (!map || !lib || !mapLoaded || days.length === 0) return;

    let cancelled = false;
    const controller = new AbortController();
    const aborted = () => cancelled || controller.signal.aborted;

    const prevScene = sceneRef.current;
    const sameScene =
      prevScene && prevScene.days === days && prevScene.selectedDay === selectedDay && prevScene.profile === profile;
    sceneRef.current = { days, selectedDay, profile };
    const motion = !sameScene && !prefersReducedMotion();
    const frames = new Set<number>();
    let pinOrder = 0;
    /** When the previous leg finishes drawing (performance.now()), so legs that arrive together still draw in turn */
    let penFreeAt = 0;
    const legCount = isOverview
      ? days.filter((d) => d.stops.length >= 2).length
      : Math.max(0, (days[selectedDay]?.stops.length || 0) - 1);
    // About a second and a half for the whole day, however many legs it has
    const legDuration = isOverview
      ? Math.min(700, Math.max(300, 1500 / Math.max(1, legCount)))
      : Math.min(520, Math.max(220, 1500 / Math.max(1, legCount)));

    const addPin = (stop: ViewerStop, dIdx: number, sIdx: number, color: string) => {
      const zh = isZhRef.current;
      const el = document.createElement("div");
      el.className =
        "rounded-full focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";
      el.style.cursor = "pointer";
      el.style.zIndex = "10";
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      const number = isOverview ? `${dIdx + 1}-${sIdx + 1}` : String(sIdx + 1);
      const typeLabel = getMarkerLabel(stop.type, zh ? "zh" : "en");
      el.setAttribute(
        "aria-label",
        zh
          ? `${isOverview ? `第 ${dIdx + 1} 天 ` : ""}第 ${sIdx + 1} 站：${stop.title}（${typeLabel}）`
          : `${isOverview ? `Day ${dIdx + 1}, ` : ""}stop ${sIdx + 1}: ${stop.title} (${typeLabel})`
      );

      const iconWrap = document.createElement("div");
      iconWrap.style.position = "relative";
      iconWrap.style.width = `${PIN}px`;
      iconWrap.style.height = `${PIN}px`;
      iconWrap.style.transition = "transform 160ms ease";
      const icon = createMarkerIconElement(stop.type, PIN);
      if (activeKeyRef.current === `${dIdx}-${sIdx}`) setMarkerSelected(icon, true);
      iconWrap.appendChild(icon);

      // Day-coloured number in Fredoka; paper on the deep shade keeps 4.5:1
      const badge = document.createElement("span");
      badge.textContent = number;
      badge.setAttribute("aria-hidden", "true");
      badge.style.cssText = `position:absolute;top:-4px;right:${isOverview ? "-12px" : "-6px"};min-width:20px;height:20px;padding:0 5px;border-radius:9999px;background:${color};color:${MAP_PAPER};font-family:var(--j-font-round);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;display:flex;align-items:center;justify-content:center;border:1.5px solid ${MAP_INK};box-shadow:0 2px 3px -1px rgba(58,53,50,0.35);`;
      iconWrap.appendChild(badge);

      // Positioned below the pin, so the pin's tip (the anchor) stays on the exact place
      const label = document.createElement("div");
      label.textContent = stop.title;
      label.setAttribute("aria-hidden", "true");
      label.style.cssText =
        // A paper name tag with an ink outline: readable on the light base map and on satellite imagery
        `position:absolute;top:calc(100% + 2px);left:50%;transform:translateX(-50%);max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 7px;border-radius:6px;background:${MAP_PAPER};color:${MAP_INK};border:1.5px solid ${MAP_INK};font-size:11px;font-weight:600;line-height:13px;box-shadow:0 3px 6px -3px rgba(58,53,50,0.45);pointer-events:none;`;

      el.appendChild(iconWrap);
      el.appendChild(label);

      const reveal = (on: boolean) => {
        el.style.zIndex = on ? "50" : "10";
        iconWrap.style.transform = on ? "translateY(-2px) scale(1.06)" : "";
        if (el.dataset.labelHidden === "1") label.style.visibility = on ? "visible" : "hidden";
      };
      el.addEventListener("mouseenter", () => reveal(true));
      el.addEventListener("mouseleave", () => reveal(false));
      el.addEventListener("focus", () => reveal(true));
      el.addEventListener("blur", () => reveal(false));
      const select = (e: Event) => {
        e.stopPropagation();
        onSelectRef.current(dIdx, sIdx);
      };
      el.addEventListener("click", select);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select(e);
        }
      });

      const marker = new lib.Marker({ element: el, anchor: "bottom" }).setLngLat([stop.lng, stop.lat]).addTo(map);
      if (motion) {
        // Stop by stop; the delay stops growing after a dozen pins so a long day never keeps you waiting
        const delay = Math.min(pinOrder++, 12) * (isOverview ? 30 : 45);
        dropPin(iconWrap, delay);
        // The label only fades: its transform belongs to the collision layout
        label.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: delay + 160, fill: "backwards" });
      }
      pinsRef.current.push({ key: `${dIdx}-${sIdx}`, lngLat: [stop.lng, stop.lat], marker, el, icon, label, width: 0 });
    };

    /**
     * Ink a solid leg from its start to its end by trimming less and less of it (needs lineMetrics on the
     * source). A dashed walking reference only fades in. The arrows show once the line is down.
     */
    const revealLeg = (srcId: string, dashed: boolean) => {
      const lineIds = [`${srcId}-casing`, `${srcId}-line`];
      const arrowId = `${srcId}-arrow`;
      const start = Math.max(performance.now(), penFreeAt);
      penFreeAt = start + legDuration;
      const finish = () => {
        try {
          if (dashed) lineIds.forEach((id, i) => map.setPaintProperty(id, "line-opacity", i === 0 ? CASING_OPACITY : 1));
          map.setPaintProperty(arrowId, "text-opacity", 1);
        } catch {}
      };
      if (dashed) {
        const id = window.setTimeout(finish, Math.max(0, start - performance.now()));
        frames.add(-id);
        return;
      }
      const step = (now: number) => {
        if (aborted() || !map.getLayer(lineIds[1])) return;
        const t = Math.min(1, Math.max(0, (now - start) / legDuration));
        const head = easeInOut(t);
        try {
          lineIds.forEach((id) => map.setPaintProperty(id, "line-trim-offset", [head, 1]));
        } catch {
          return;
        }
        if (t < 1) frames.add(requestAnimationFrame(step));
        else finish();
      };
      frames.add(requestAnimationFrame(step));
    };

    /** An ink-pad line over a warm ink casing, like a route traced with a felt pen and outlined in ink */
    const drawLeg = (srcId: string, geometry: any, ink: string, dashed: boolean) => {
      if (!geometry || !safeGetStyle(map) || map.getSource(srcId)) return;
      // Hidden at first when it is about to be drawn on
      const hidden = motion
        ? dashed
          ? { "line-opacity": 0, "line-opacity-transition": { duration: 320, delay: 0 } }
          : { "line-trim-offset": [0, 1] }
        : {};
      try {
        map.addSource(srcId, {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry },
          ...(motion ? { lineMetrics: true } : {}),
        });
        map.addLayer({
          id: `${srcId}-casing`,
          type: "line",
          source: srcId,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": MAP_INK,
            "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5.5, 14, 7.5],
            "line-opacity": CASING_OPACITY,
            ...hidden,
          } as any,
        });
        map.addLayer({
          id: `${srcId}-line`,
          type: "line",
          source: srcId,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": ink,
            "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 14, 4.5],
            "line-opacity": 1,
            ...(dashed ? { "line-dasharray": [2.4, 1.8] } : {}),
            ...hidden,
          } as any,
        });
        map.addLayer({
          id: `${srcId}-arrow`,
          type: "symbol",
          source: srcId,
          layout: {
            "symbol-placement": "line",
            "text-field": "▶",
            "text-size": 10,
            "symbol-spacing": 110,
            "text-keep-upright": false,
          },
          paint: {
            "text-color": MAP_PAPER,
            "text-halo-color": MAP_INK,
            "text-halo-width": 1.5,
            ...(motion ? { "text-opacity": 0, "text-opacity-transition": { duration: 200, delay: 0 } } : {}),
          } as any,
        });
        if (motion) revealLeg(srcId, dashed);
      } catch {}
    };

    const render = async () => {
      clearOverlay();
      setLegs([]);
      setOverseasNote(false);

      const dayIndices = isOverview ? days.map((_, i) => i) : days[selectedDay] ? [selectedDay] : [];
      dayIndices.forEach((dIdx) => {
        const color = dayColor(dIdx);
        days[dIdx].stops.forEach((s, sIdx) => addPin(s, dIdx, sIdx, color));
      });
      fitViewRef.current();
      requestAnimationFrame(() => layoutLabels());

      if (!dayIndices.some((d) => days[d].stops.length >= 2)) return;

      setRouting(true);
      const next: ViewerLeg[] = [];
      let sawOverseas = false;
      try {
        // Start every lookup now; the loop below still draws them in order
        if (profile !== "transit") {
          dayIndices.forEach((dIdx) => {
            const pts = days[dIdx].stops.map((s): [number, number] => [s.lng, s.lat]);
            if (pts.length < 2) return;
            if (isOverview && pts.length <= 25) void fetchMapboxRoute(profile, pts);
            else warmMapboxLegs(profile, pts);
          });
        }

        for (const dIdx of dayIndices) {
          const stops = days[dIdx].stops;
          const ink = dayInk(dIdx);
          if (stops.length < 2) continue;

          // Overview: one request per day is enough for the line and the totals
          if (isOverview && profile !== "transit" && stops.length <= 25) {
            const route = await fetchMapboxRoute(profile, stops.map((s): [number, number] => [s.lng, s.lat]));
            if (aborted()) return;
            if (route?.geometry) {
              drawLeg(`${prefix}-day-${dIdx}`, route.geometry, ink, false);
              next.push({ dayIndex: dIdx, fromIndex: -1, distance: route.distance, duration: route.duration, mode: profile });
            }
            continue;
          }

          for (let i = 0; i < stops.length - 1; i++) {
            if (aborted()) return;
            const from = stops[i];
            const to = stops[i + 1];
            let leg: ViewerLeg | null = null;
            let geometry: any = null;

            if (profile === "transit") {
              const res = await fetchTransitRoute([from.lng, from.lat], [to.lng, to.lat]);
              if (aborted()) return;
              const td = res?.data;
              if (res?.success && td?.coordinates?.length >= 2) {
                geometry = td.geometry || { type: "LineString", coordinates: td.coordinates };
                leg = {
                  dayIndex: dIdx,
                  fromIndex: i,
                  distance: td.distance || 0,
                  duration: td.duration || 0,
                  mode: "transit",
                  summary: td.summary,
                  cost: td.cost ?? null,
                  steps: td.steps || [],
                };
              } else if (res?.overseas) {
                sawOverseas = true;
              }
            }

            if (!leg) {
              // Transit is not available here: a walking reference path, drawn dashed
              const mode = profile === "transit" ? "walking" : profile;
              const route = await fetchMapboxRoute(mode, [
                [from.lng, from.lat],
                [to.lng, to.lat],
              ]);
              if (aborted()) return;
              if (route) {
                geometry = route.geometry;
                leg = {
                  dayIndex: dIdx,
                  fromIndex: i,
                  distance: route.distance,
                  duration: route.duration,
                  mode,
                  fallback: profile === "transit",
                };
              }
            }

            if (!leg) continue;
            drawLeg(`${prefix}-seg-${dIdx}-${i}`, geometry, ink, Boolean(leg.fallback));
            next.push(leg);
          }
        }
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      } finally {
        if (!cancelled) {
          setLegs(next);
          setOverseasNote(sawOverseas);
          setRouting(false);
        }
      }
    };

    render();
    return () => {
      cancelled = true;
      controller.abort();
      // Positive ids are animation frames, negative ones timeouts
      frames.forEach((id) => (id > 0 ? cancelAnimationFrame(id) : window.clearTimeout(-id)));
    };
  }, [map, mapLoaded, styleVersion, days, selectedDay, isOverview, profile, prefix, clearOverlay, layoutLabels]);

  // Leave nothing behind when the page goes away
  useEffect(() => () => clearOverlay(), [clearOverlay]);

  return { legs, routing, overseasNote, fitView };
}
