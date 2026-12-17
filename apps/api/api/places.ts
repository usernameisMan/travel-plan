import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { gcj02ToWgs84, outOfChina, wgs84ToGcj02 } from "../lib/gcj";

const router: ExpressRouter = Router();

export interface PlaceSearchResult {
  id: string;
  name: string;
  /** District and street address, for telling same-named places apart; not part of the creator's text */
  address: string;
  /** Gaode POI type code (e.g. 110202); the frontend maps it to a Place Type */
  typecode: string;
  lng: number;
  lat: number;
}

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * GET /api/places/search?keywords=西湖&lng=120.15&lat=30.25
 * Place search for the editor, backed by Gaode input tips so places in China are found by their
 * Chinese names. lng/lat (WGS-84, optional) bias results toward the map view. Coordinates come
 * back in WGS-84. Signed-in only: every call spends the shared Gaode quota.
 */
router.get("/search", async (req: Request, res: Response) => {
  const keywords = asText(req.query.keywords).trim().slice(0, 60);
  if (!keywords) {
    return res.status(400).json({ success: false, message: "keywords is required" });
  }
  const amapKey = process.env.AMAP_MAPS_API_KEY;
  if (!amapKey) {
    return res.status(503).json({ success: false, message: "Place search is not configured" });
  }

  const lng = Number(req.query.lng);
  const lat = Number(req.query.lat);
  let locationParam = "";
  if (Number.isFinite(lng) && Number.isFinite(lat) && !outOfChina(lng, lat)) {
    const [gLng, gLat] = wgs84ToGcj02(lng, lat);
    locationParam = `&location=${gLng.toFixed(6)},${gLat.toFixed(6)}`;
  }

  try {
    const url =
      `https://restapi.amap.com/v3/assistant/inputtips?keywords=${encodeURIComponent(keywords)}` +
      `${locationParam}&datatype=poi&key=${amapKey}&output=JSON`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    const data = (await resp.json()) as { status?: string; info?: string; tips?: any[] };
    if (data.status !== "1") {
      console.warn("[Places] Gaode inputtips error:", data.info);
      return res.status(502).json({ success: false, message: "Place search failed" });
    }

    const results: PlaceSearchResult[] = [];
    for (const tip of data.tips || []) {
      // Bus lines and district names come without a point location
      const loc = asText(tip.location);
      if (!loc.includes(",")) continue;
      const [gLng, gLat] = loc.split(",").map(Number);
      if (!Number.isFinite(gLng) || !Number.isFinite(gLat)) continue;
      const [wLng, wLat] = gcj02ToWgs84(gLng, gLat);
      results.push({
        id: asText(tip.id) || `${gLng},${gLat}`,
        name: asText(tip.name),
        address: [asText(tip.district), asText(tip.address)].filter(Boolean).join(" "),
        typecode: asText(tip.typecode),
        lng: Number(wLng.toFixed(6)),
        lat: Number(wLat.toFixed(6)),
      });
      if (results.length >= 8) break;
    }

    return res.json({ success: true, data: results });
  } catch (err) {
    console.error("[Places] search error:", err);
    return res.status(502).json({ success: false, message: "Place search failed" });
  }
});

export default router;
