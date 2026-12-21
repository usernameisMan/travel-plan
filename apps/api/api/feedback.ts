import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";

// User feedback (/api/feedback). Signed-in only. A user may have one unresolved item at a time
// (status open or accepted); once an admin marks it resolved they can send another.

const router: ExpressRouter = Router();

// Same limits as apps/web/src/lib/feedback.ts
export const FEEDBACK_MIN_LENGTH = 5;
export const FEEDBACK_MAX_LENGTH = 1000;
const MAX_PAGE_PATH = 300;
const MY_FEEDBACK_LIMIT = 50;

const FEEDBACK_COLUMNS = `id, content, page_path AS "pagePath", status, created_at AS "createdAt",
  accepted_at AS "acceptedAt", resolved_at AS "resolvedAt"`;

function sendError(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, code, message });
}

/** Only keep a same-site path such as /travelPlans/12, never a full URL or query string */
function readPagePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.trim().split(/[?#]/)[0];
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  return path.slice(0, MAX_PAGE_PATH);
}

// GET /api/feedback/mine — my feedback, newest first
router.get("/mine", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const rows = await AppDataSource.query(
      `SELECT ${FEEDBACK_COLUMNS} FROM user_feedback WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT ${MY_FEEDBACK_LIMIT}`,
      [userId]
    );
    const hasPending = rows.some((row: { status: string }) => row.status !== "resolved");
    res.json({ success: true, data: rows, count: rows.length, hasPending });
  } catch (error) {
    console.error("Error in GET /feedback/mine:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/feedback — { content, pagePath? }
router.post("/", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    if (content.length < FEEDBACK_MIN_LENGTH || content.length > FEEDBACK_MAX_LENGTH) {
      return sendError(
        res,
        400,
        "INVALID_CONTENT",
        `反馈内容需为 ${FEEDBACK_MIN_LENGTH}–${FEEDBACK_MAX_LENGTH} 字`
      );
    }
    const pagePath = readPagePath(req.body?.pagePath);

    // ON CONFLICT against the partial unique index: a second unresolved item is never inserted
    const [row] = await AppDataSource.query(
      `INSERT INTO user_feedback (user_id, content, page_path) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) WHERE status <> 'resolved' DO NOTHING
       RETURNING ${FEEDBACK_COLUMNS}`,
      [userId, content, pagePath]
    );
    if (!row) {
      return sendError(res, 409, "FEEDBACK_PENDING", "你还有一条反馈未解决，解决后才能再提交");
    }
    res.status(201).json({ success: true, data: row });
  } catch (error) {
    console.error("Error in POST /feedback:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
