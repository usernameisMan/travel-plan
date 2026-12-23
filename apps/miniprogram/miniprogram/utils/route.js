// Turns what the route endpoints return into what the pages show.
const { t } = require("./i18n");
const { wgs84ToGcj02 } = require("./gcj");
const { placeTypeName } = require("./placeTypes");

// Same order as DAY_COLORS in apps/web/src/lib/dayColors.ts; white text on them keeps 4.5:1 contrast
const DAY_COLORS = ["#B4452E", "#2A7D66", "#356FA6", "#8A6212", "#6B52A3", "#8E5524", "#A6466B", "#5A524D"];
const dayColor = (dayIndex) => DAY_COLORS[dayIndex % DAY_COLORS.length];

const META_START = "<!--PLANPINGO_META:";
const META_END = "-->";
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** Splits a stop's description into its text and the details stored behind it (see web lib/markerMeta.ts) */
function parseDescription(raw) {
  const source = text(raw);
  const start = source.indexOf(META_START);
  if (start === -1) return { summary: source, photos: [], details: [] };
  const summary = source.slice(0, start).trim();
  const end = source.lastIndexOf(META_END);
  let meta = {};
  try {
    meta = JSON.parse(source.slice(start + META_START.length, end)) || {};
  } catch (error) {
    // Damaged details: the text alone is still worth showing
  }
  const images = Array.isArray(meta.images) ? meta.images : [meta.imageUrl];
  return {
    summary,
    // WeChat only loads https images
    photos: images.map((url) => text(url).replace(/^http:/i, "https:")).filter((url) => /^https:\/\//i.test(url)),
    details: ["ticket", "entrance", "duration", "tips"]
      .filter((key) => text(meta[key]))
      .map((key) => ({ label: t[key], value: text(meta[key]) })),
  };
}

const pad = (n) => String(n).padStart(2, "0");

/** 2026-12-23 18:05 in the phone's own time zone */
function formatTime(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Days with their stops. `markerId` is a number unique in the route, as the map component needs. */
function toDays(itineraryDays) {
  let markerId = 0;
  return (Array.isArray(itineraryDays) ? itineraryDays : []).map((day, dayIndex) => {
    const stops = [];
    (Array.isArray(day.markers) ? day.markers : []).forEach((m) => {
      const lng = parseFloat(m.lng);
      const lat = parseFloat(m.lat);
      if (m.locked || Number.isNaN(lng) || Number.isNaN(lat) || (lng === 0 && lat === 0)) return;
      const [longitude, latitude] = wgs84ToGcj02(lng, lat);
      markerId += 1;
      stops.push({
        markerId,
        number: stops.length + 1,
        title: text(m.title),
        typeName: placeTypeName(m.type),
        longitude,
        latitude,
        ...parseDescription(m.description),
      });
    });
    const label = t.day(dayIndex + 1);
    const name = text(day.name);
    return {
      index: dayIndex,
      label,
      // Many days are only named "第1天", which the label already says
      name: /^第\s*\d+\s*天$/.test(name) ? "" : name,
      description: text(day.description),
      color: dayColor(dayIndex),
      stops,
    };
  });
}

/** Markers and lines for the days on show */
function toMapLayers(days) {
  const markers = [];
  const polyline = [];
  days.forEach((day) => {
    day.stops.forEach((stop) => {
      markers.push({
        id: stop.markerId,
        longitude: stop.longitude,
        latitude: stop.latitude,
        iconPath: "/images/stop.png",
        width: 12,
        height: 12,
        anchor: { x: 0.5, y: 0.5 },
        callout: {
          content: String(stop.number),
          display: "ALWAYS",
          color: "#FFFDF9",
          bgColor: day.color,
          fontSize: 13,
          padding: 6,
          borderRadius: 14,
          textAlign: "center",
        },
      });
    });
    if (day.stops.length > 1) {
      polyline.push({
        points: day.stops.map(({ longitude, latitude }) => ({ longitude, latitude })),
        color: day.color,
        width: 4,
        dottedLine: true,
      });
    }
  });
  return { markers, polyline };
}

/** One row of a route list. Code-gated routes that are still locked show no counts. */
function toCard(route, unlocked = true) {
  const meta = [];
  if (unlocked && route.days) meta.push(t.dayCount(route.days));
  if (unlocked && route.places) meta.push(t.stopCount(route.places));
  if (route.creator && route.creator.name) meta.push(t.by(route.creator.name));
  return {
    id: route.id,
    name: route.name || "",
    description: text(route.description).replace(/\s+/g, " "),
    cover: /^https:\/\//i.test(route.coverImgUrl || "") ? route.coverImgUrl : "",
    meta: meta.join(" · "),
    until: route.accessExpiresAt ? t.validUntil(formatTime(route.accessExpiresAt)) : "",
  };
}

module.exports = { formatTime, toCard, toDays, toMapLayers };
