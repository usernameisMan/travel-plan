import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { optionalAuth } from "./middleware/auth";

// Site-wide announcements (/api/announcements). Admins publish them under /api/admin/announcements.
// Every publish is a new row and its id is the version; only the newest row is ever shown, and
// nothing is shown once that one is withdrawn. Text is plain text, never HTML.

export const announcementsPublicRouter: ExpressRouter = Router();
export const announcementsAuthRouter: ExpressRouter = Router();

// PostgreSQL INTEGER
const MAX_VERSION = 2147483647;

// GET /api/announcements/current — the announcement on show, or null. `read` is only ever true for a
// signed-in user; visitors keep their own read mark in the browser.
announcementsPublicRouter.get("/current", optionalAuth, async (req: Request, res: Response) => {
  try {
    const [row] = await AppDataSource.query(
      `SELECT a.id AS "version", a.title_zh AS "titleZh", a.content_zh AS "contentZh",
              a.title_en AS "titleEn", a.content_en AS "contentEn", a.published_at AS "publishedAt",
              a.withdrawn_at IS NOT NULL AS "withdrawn",
              EXISTS (SELECT 1 FROM announcement_reads r WHERE r.user_id = $1::text AND r.version >= a.id) AS "read"
       FROM announcements a ORDER BY a.id DESC LIMIT 1`,
      [req.user?.sub ?? null]
    );
    res.setHeader("Cache-Control", "no-store");
    if (!row || row.withdrawn) return res.json({ success: true, data: null });
    const { withdrawn: _withdrawn, ...data } = row;
    res.json({ success: true, data });
  } catch (error) {
    console.error("Error in GET /announcements/current:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/announcements/read — { version }: this user has read that version (and every older one)
announcementsAuthRouter.post("/read", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "请先登录" });
    const version = req.body?.version;
    if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) {
      return res.status(400).json({ success: false, code: "INVALID_VERSION", message: "公告版本无效" });
    }
    // Selecting from announcements keeps a made-up future version from being stored
    const [row] = await AppDataSource.query(
      `INSERT INTO announcement_reads (user_id, version)
       SELECT $1::text, id FROM announcements WHERE id = $2::int
       ON CONFLICT (user_id) DO UPDATE SET
         version = GREATEST(announcement_reads.version, EXCLUDED.version), read_at = NOW()
       RETURNING version`,
      [userId, version]
    );
    if (!row) return res.status(404).json({ success: false, code: "ANNOUNCEMENT_NOT_FOUND", message: "公告不存在" });
    res.json({ success: true, data: { version: row.version } });
  } catch (error) {
    console.error("Error in POST /announcements/read:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});
