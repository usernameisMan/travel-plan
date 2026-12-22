import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { Packet } from "../lib/entities/Packet";
import { PacketPurchase } from "../lib/entities/PacketPurchase";
import { resolveRouteAccess } from "../lib/access";
import { loadSubscriptions } from "../lib/creators";

// "Been here" stamps (/api/stamps): which stops of a route the signed-in reader has visited.
// One row per reader and route. Clients read once when a route opens and send stamps in batches, as
// changes rather than the whole list, so two phones never overwrite each other.

const router: ExpressRouter = Router();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Far above any real route; only keeps a broken client from sending huge lists
const MAX_IDS = 1000;
// PostgreSQL INTEGER
const MAX_PACKET_ID = 2147483647;

function parsePacketId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 && id <= MAX_PACKET_ID ? id : null;
}

/** Marker ids from the request body; null when the field is not a list or is too long */
function parseStopIds(raw: unknown): string[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_IDS) return null;
  return raw.filter((id): id is string => typeof id === "string" && UUID_PATTERN.test(id)).map((id) => id.toLowerCase());
}

/**
 * Answers the request itself and returns false unless this reader may see the route's stops right now.
 * A locked route gets the same bare refusal for reading and writing: no stop count, no ids.
 */
async function requireUnlocked(packetId: number, userId: string, res: Response): Promise<boolean> {
  const packet = await AppDataSource.getRepository(Packet).findOne({ where: { id: packetId } });
  if (packet) {
    // The creator needs no pass, so skip looking for one
    const isOwner = packet.userId === userId;
    const [purchase, subscriptions] = await Promise.all([
      isOwner
        ? null
        : AppDataSource.getRepository(PacketPurchase).findOne({
            where: { userId, itemId: packetId.toString(), itemType: "packet" },
          }),
      loadSubscriptions(isOwner ? null : userId),
    ]);
    if (resolveRouteAccess(packet, userId, purchase, subscriptions.get(packet.userId)).unlocked) return true;
    if (packet.isPublic) {
      res.status(403).json({ success: false, code: "ROUTE_LOCKED", message: "请先凭分享码解锁该路线" });
      return false;
    }
  }
  res.status(404).json({ success: false, code: "ROUTE_NOT_FOUND", message: "路线不存在" });
  return false;
}

// GET /api/stamps/:packetId — { stopIds } this reader has stamped
router.get("/:packetId", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "请先登录" });
    const packetId = parsePacketId(req.params.packetId);
    if (packetId === null) return res.status(400).json({ success: false, code: "INVALID_ROUTE", message: "路线 ID 无效" });
    if (!(await requireUnlocked(packetId, userId, res))) return;

    const [row] = await AppDataSource.query(
      `SELECT stop_ids AS "stopIds" FROM route_stamps WHERE packet_id = $1 AND user_id = $2`,
      [packetId, userId]
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: { stopIds: row?.stopIds ?? [] } });
  } catch (error) {
    console.error("Error in GET /stamps/:packetId:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/stamps/:packetId — { add?, remove? }: stop ids stamped and un-stamped since the last sync.
// Sending the same change twice is harmless. Returns the merged { stopIds }.
router.post("/:packetId", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "请先登录" });
    const packetId = parsePacketId(req.params.packetId);
    if (packetId === null) return res.status(400).json({ success: false, code: "INVALID_ROUTE", message: "路线 ID 无效" });
    const add = parseStopIds(req.body?.add);
    const remove = parseStopIds(req.body?.remove);
    // Nothing to change: refuse rather than store an empty row
    if (!add || !remove || add.length + remove.length === 0) {
      return res.status(400).json({ success: false, code: "INVALID_STOPS", message: "站点列表无效" });
    }
    if (!(await requireUnlocked(packetId, userId, res))) return;

    // Only stops the route still has are kept, so a row never outgrows its route
    const stops: Array<{ id: string }> = await AppDataSource.query(
      `SELECT m.id::text AS id FROM marker m
       JOIN itinerary_day d ON d.id::text = m.day_id::text
       WHERE d.packet_id::text = $1`,
      [packetId.toString()]
    );
    const current = stops.map((stop) => stop.id);
    const known = new Set(current);

    const [row] = await AppDataSource.query(
      `INSERT INTO route_stamps AS s (packet_id, user_id, stop_ids)
       VALUES ($1, $2, $3::uuid[])
       ON CONFLICT (packet_id, user_id) DO UPDATE SET
         stop_ids = ARRAY(
           SELECT DISTINCT x FROM unnest(s.stop_ids || EXCLUDED.stop_ids) AS x
           WHERE x = ANY($4::uuid[]) AND x <> ALL($5::uuid[])
         ),
         updated_at = NOW()
       RETURNING stop_ids AS "stopIds"`,
      [packetId, userId, Array.from(new Set(add)).filter((id) => known.has(id) && !remove.includes(id)), current, remove]
    );
    res.json({ success: true, data: { stopIds: row.stopIds } });
  } catch (error) {
    console.error("Error in POST /stamps/:packetId:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
