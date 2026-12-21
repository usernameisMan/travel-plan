import { Router, Request, Response, NextFunction } from "express";
import type { Router as ExpressRouter } from "express";
import type { EntityManager } from "typeorm";
import { AppDataSource } from "../lib/data-source";
import { AUTH0_ISSUER, checkJwt, extractUser, handleAuthError } from "./middleware/auth";
import {
  adminConfigProblem,
  getAdminSecret,
  getSuperAdminEmails,
  requireAdmin,
  requireSuperAdmin,
  signAdminToken,
  type AdminRole,
} from "./middleware/admin";
import { CODE_CREDIT_COST, ensureUserCreditAccount, parseId } from "./creator";

// Admin console API (/api/admin/*). Mounted before the global checkJwt: only POST /session takes an
// Auth0 token; everything else takes the admin token it returns.

const router: ExpressRouter = Router();

const PAGE_SIZE = 50;
const MAX_CREDIT_CHANGE = 100000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Handler = (req: Request, res: Response) => Promise<unknown>;

// Express 5 forwards rejected promises, but a JSON 500 is friendlier to the console
const wrap = (handler: Handler) => (req: Request, res: Response, next: NextFunction) =>
  handler(req, res).catch((error) => {
    console.error(`Admin ${req.method} ${req.path} failed:`, error);
    if (res.headersSent) return next(error);
    res.status(500).json({ success: false, message: "服务器错误，请稍后重试" });
  });

function fail(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, code, message });
}

function pageOf(req: Request): number {
  const page = parseInt(String(req.query.page || "1"), 10);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** A LIKE pattern for a search box, with the user's own % and _ taken literally */
function likePattern(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  return text ? `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : "";
}

function readReason(raw: unknown): string | null {
  const reason = typeof raw === "string" ? raw.trim() : "";
  return reason.length >= 2 && reason.length <= 500 ? reason : null;
}

async function audit(
  manager: EntityManager,
  req: Request,
  entry: { action: string; targetType: string; targetId: string | number; detail?: unknown; reason?: string | null }
) {
  await manager.query(
    `INSERT INTO admin_audit_log (admin_id, admin_email, action, target_type, target_id, detail, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      req.admin!.id,
      req.admin!.email,
      entry.action,
      entry.targetType,
      String(entry.targetId),
      entry.detail === undefined ? null : JSON.stringify(entry.detail),
      entry.reason ?? null,
    ]
  );
}

// ─── Session ────────────────────────────────────────────────────────────────

interface VerifiedProfile {
  email: string | null;
  emailVerified: boolean;
}

/** Ask Auth0 who owns this access token; the client's own claims about its email are never used */
async function fetchVerifiedProfile(authorization: string, sub: string): Promise<VerifiedProfile | null> {
  const resp = await fetch(new URL("userinfo", AUTH0_ISSUER), {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    console.warn("Auth0 /userinfo refused the admin sign-in:", resp.status);
    return null;
  }
  const info = (await resp.json()) as { sub?: string; email?: string; email_verified?: boolean };
  if (info.sub !== sub) return null;
  return {
    email: typeof info.email === "string" ? info.email.trim().toLowerCase() : null,
    emailVerified: info.email_verified === true,
  };
}

// POST /api/admin/session — exchange an Auth0 access token for an admin console token
router.post(
  "/session",
  checkJwt,
  extractUser,
  handleAuthError,
  wrap(async (req, res) => {
    const configProblem = adminConfigProblem();
    if (configProblem || !getAdminSecret()) {
      return fail(res, 503, "ADMIN_NOT_CONFIGURED", configProblem || "管理后台尚未配置");
    }
    const sub = req.user?.sub;
    if (!sub) return fail(res, 401, "UNAUTHENTICATED", "请先登录");

    const profile = await fetchVerifiedProfile(req.headers.authorization || "", sub);
    if (!profile) return fail(res, 401, "PROFILE_UNAVAILABLE", "无法确认登录身份，请重新登录");
    const verifiedEmail = profile.emailVerified ? profile.email : null;

    const admin = await AppDataSource.transaction(async (manager) => {
      if (verifiedEmail && getSuperAdminEmails().has(verifiedEmail)) {
        // Super admins come from the environment; their row is created or re-bound to this login
        await manager.query(`UPDATE admin_users SET user_id = NULL WHERE user_id = $1 AND email_lower <> $2`, [
          sub,
          verifiedEmail,
        ]);
        await manager.query(
          `INSERT INTO admin_users (email_lower, user_id, role, created_by)
           VALUES ($1, $2, 'super', 'env')
           ON CONFLICT (email_lower) DO UPDATE SET user_id = EXCLUDED.user_id, role = 'super'`,
          [verifiedEmail, sub]
        );
      }

      let [row] = await manager.query(
        `SELECT id, email_lower AS "email", user_id AS "userId", role FROM admin_users WHERE user_id = $1`,
        [sub]
      );
      if (!row && verifiedEmail) {
        // An admin added by email signs in for the first time: bind the row to this Auth0 user
        [row] = await manager.query(
          `UPDATE admin_users SET user_id = $1 WHERE email_lower = $2 AND user_id IS NULL
           RETURNING id, email_lower AS "email", user_id AS "userId", role`,
          [sub, verifiedEmail]
        );
      }
      if (!row) return null;
      await manager.query(`UPDATE admin_users SET last_login_at = NOW() WHERE id = $1`, [row.id]);
      return row as { id: number; email: string; userId: string; role: AdminRole };
    });

    if (!admin) {
      return fail(
        res,
        403,
        "NOT_ADMIN",
        profile.emailVerified ? "该账号不是管理员" : "该账号不是管理员（如已被添加，请先在 Auth0 验证邮箱）"
      );
    }

    const { token, expiresAt } = signAdminToken({ id: Number(admin.id), userId: admin.userId });
    const role: AdminRole =
      admin.role === "super" || getSuperAdminEmails().has(admin.email) ? "super" : "admin";
    res.json({ success: true, data: { token, expiresAt, admin: { email: admin.email, role } } });
  })
);

// Everything below needs the admin token (Express 5 forwards a rejected promise to the error handler)
router.use(requireAdmin);

router.get(
  "/me",
  wrap(async (req, res) => {
    res.json({ success: true, data: { email: req.admin!.email, role: req.admin!.role } });
  })
);

// ─── Accounts ───────────────────────────────────────────────────────────────

// Every user the site knows: anyone with a username, a credit account or a route
const KNOWN_USERS_CTE = `
  WITH ids AS (
    SELECT user_id FROM user_accounts
    UNION SELECT user_id FROM user_code_credits
    UNION SELECT user_id FROM packet WHERE user_id IS NOT NULL
  )`;

// The editable nickname and the mirrored Auth0 profile of each user (rows may be missing)
const IDENTITY_JOINS = `
  LEFT JOIN creator_profiles cp ON cp.user_id = ids.user_id
  LEFT JOIN user_identities ui ON ui.provider = 'auth0' AND ui.provider_user_id = ids.user_id`;

const balanceSql = `(COALESCE(c.day_credits, 0) + COALESCE(c.perm_credits, 0) * ${CODE_CREDIT_COST.permanent})`;

router.get(
  "/users",
  wrap(async (req, res) => {
    const page = pageOf(req);
    const pattern = likePattern(req.query.q);
    // Also matches our numeric user ID, the nickname and the mirrored Auth0 email
    const where = pattern
      ? `WHERE ua.username_lower LIKE LOWER($1) OR ids.user_id ILIKE $1 OR ua.uid::text LIKE $1
           OR cp.display_name ILIKE $1 OR ui.email ILIKE $1`
      : `WHERE $1 = ''`;
    const params = [pattern];
    const [rows, [{ total }]] = await Promise.all([
      AppDataSource.query(
        `${KNOWN_USERS_CTE}
         SELECT ids.user_id AS "userId", ua.uid::int AS "uid", ua.username, ua.created_at AS "createdAt",
                NULLIF(cp.display_name, '') AS "displayName", ui.email, ui.connection,
                ${balanceSql}::int AS "balance",
                (SELECT COUNT(*) FROM packet p WHERE p.user_id = ids.user_id)::int AS "routes",
                (SELECT COUNT(*) FROM packet p WHERE p.user_id = ids.user_id AND p.admin_disabled_at IS NOT NULL)::int AS "disabledRoutes"
         FROM ids
         LEFT JOIN user_accounts ua ON ua.user_id = ids.user_id
         LEFT JOIN user_code_credits c ON c.user_id = ids.user_id
         ${IDENTITY_JOINS}
         ${where}
         ORDER BY ua.created_at DESC NULLS LAST, ids.user_id
         LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
        params
      ),
      AppDataSource.query(
        `${KNOWN_USERS_CTE}
         SELECT COUNT(*)::int AS total FROM ids LEFT JOIN user_accounts ua ON ua.user_id = ids.user_id
         ${IDENTITY_JOINS} ${where}`,
        params
      ),
    ]);
    res.json({ success: true, data: rows, count: rows.length, total, page, pageSize: PAGE_SIZE });
  })
);

async function userExists(userId: string): Promise<boolean> {
  const [row] = await AppDataSource.query(`${KNOWN_USERS_CTE} SELECT 1 FROM ids WHERE user_id = $1`, [userId]);
  return Boolean(row);
}

router.get(
  "/users/:userId",
  wrap(async (req, res) => {
    const userId = req.params.userId;
    if (!(await userExists(userId))) return fail(res, 404, "USER_NOT_FOUND", "用户不存在");

    const [[account], [credits], transactions, routes] = await Promise.all([
      AppDataSource.query(
        `SELECT ua.uid::int AS "uid", ua.username, ua.created_at AS "createdAt",
                NULLIF(cp.display_name, '') AS "displayName",
                ui.email, ui.email_verified AS "emailVerified", ui.connection,
                ui.last_login_at AS "lastLoginAt", ui.synced_at AS "syncedAt"
         FROM (SELECT $1::text AS user_id) ids
         LEFT JOIN user_accounts ua ON ua.user_id = ids.user_id
         ${IDENTITY_JOINS}`,
        [userId]
      ),
      AppDataSource.query(
        `SELECT ${balanceSql}::int AS "balance", c.total_day_purchased AS "totalPurchased"
         FROM user_code_credits c WHERE c.user_id = $1`,
        [userId]
      ),
      AppDataSource.query(
        `SELECT id, delta, tx_type AS "txType", note, created_at AS "createdAt"
         FROM credit_transactions WHERE user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [userId]
      ),
      AppDataSource.query(
        `SELECT id, name, share_type AS "shareType", is_public AS "isPublic",
                admin_disabled_at AS "adminDisabledAt", created_at AS "createdAt"
         FROM packet WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200`,
        [userId]
      ),
    ]);
    res.json({
      success: true,
      data: {
        userId,
        uid: account?.uid ?? null,
        username: account?.username || null,
        displayName: account?.displayName || null,
        email: account?.email || null,
        emailVerified: account?.emailVerified ?? null,
        connection: account?.connection || null,
        lastLoginAt: account?.lastLoginAt || null,
        syncedAt: account?.syncedAt || null,
        createdAt: account?.createdAt || null,
        balance: credits?.balance ?? null,
        totalPurchased: credits?.totalPurchased ?? 0,
        transactions,
        routes,
      },
    });
  })
);

// POST /api/admin/users/:userId/credits — { mode: add | subtract | set, amount, reason }
router.post(
  "/users/:userId/credits",
  wrap(async (req, res) => {
    const userId = req.params.userId;
    const mode = req.body?.mode;
    const amount = Number(req.body?.amount);
    const reason = readReason(req.body?.reason);
    if (!["add", "subtract", "set"].includes(mode)) return fail(res, 400, "INVALID_MODE", "调整方式无效");
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_CREDIT_CHANGE || (mode !== "set" && amount === 0)) {
      return fail(res, 400, "INVALID_AMOUNT", `积分数量需为 ${mode === "set" ? 0 : 1}–${MAX_CREDIT_CHANGE} 的整数`);
    }
    if (!reason) return fail(res, 400, "REASON_REQUIRED", "请填写调整原因（2–500 字）");
    if (!(await userExists(userId))) return fail(res, 404, "USER_NOT_FOUND", "用户不存在");

    // Also folds legacy permanent-card credits into the single balance first
    await ensureUserCreditAccount(userId);

    const result = await AppDataSource.transaction(async (manager) => {
      const [account] = await manager.query(
        `SELECT day_credits AS "balance" FROM user_code_credits WHERE user_id = $1 FOR UPDATE`,
        [userId]
      );
      const before = Number(account?.balance || 0);
      const after = mode === "add" ? before + amount : mode === "subtract" ? before - amount : amount;
      if (after < 0) return { error: "NEGATIVE" as const, before };
      if (after === before) return { error: "UNCHANGED" as const, before };

      await manager.query(`UPDATE user_code_credits SET day_credits = $1, updated_at = NOW() WHERE user_id = $2`, [
        after,
        userId,
      ]);
      // Hidden from the user's own history (GET /api/credits/me filters admin_adjust out)
      await manager.query(
        `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, note)
         VALUES ($1, 'credit', $2, 'admin_adjust', $3)`,
        [userId, after - before, `${req.admin!.email}: ${reason}`.slice(0, 600)]
      );
      await audit(manager, req, {
        action: "credits_adjust",
        targetType: "user",
        targetId: userId,
        detail: { mode, amount, before, after },
        reason,
      });
      return { before, after };
    });

    if ("error" in result) {
      return result.error === "NEGATIVE"
        ? fail(res, 409, "NEGATIVE_BALANCE", `余额只有 ${result.before}，不能扣成负数`)
        : fail(res, 409, "UNCHANGED", "余额没有变化");
    }
    res.json({ success: true, data: { userId, before: result.before, balance: result.after } });
  })
);

// ─── Routes ─────────────────────────────────────────────────────────────────

router.get(
  "/routes",
  wrap(async (req, res) => {
    const page = pageOf(req);
    const pattern = likePattern(req.query.q);
    const status = String(req.query.status || "all");
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (pattern) {
      params.push(pattern);
      conditions.push(`(p.name ILIKE $1 OR ua.username_lower LIKE LOWER($1) OR p.user_id ILIKE $1 OR p.id::text = TRIM(BOTH '%' FROM $1))`);
    }
    if (status === "disabled") conditions.push(`p.admin_disabled_at IS NOT NULL`);
    else if (status === "public") conditions.push(`p.is_public IS TRUE AND p.admin_disabled_at IS NULL`);
    else if (status === "private") conditions.push(`p.is_public IS NOT TRUE AND p.admin_disabled_at IS NULL`);
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rows, [{ total }]] = await Promise.all([
      AppDataSource.query(
        `SELECT p.id, p.name, p.user_id AS "userId", ua.username, p.share_type AS "shareType",
                p.is_public AS "isPublic", p.share_views AS "shareViews",
                p.admin_disabled_at AS "adminDisabledAt", p.admin_disabled_reason AS "adminDisabledReason",
                p.admin_disabled_by AS "adminDisabledBy", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                (SELECT COUNT(*) FROM itinerary_day d WHERE d.packet_id = p.id::text)::int AS "days"
         FROM packet p
         LEFT JOIN user_accounts ua ON ua.user_id = p.user_id
         ${where}
         ORDER BY p.updated_at DESC NULLS LAST, p.id DESC
         LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
        params
      ),
      AppDataSource.query(
        `SELECT COUNT(*)::int AS total FROM packet p LEFT JOIN user_accounts ua ON ua.user_id = p.user_id ${where}`,
        params
      ),
    ]);
    res.json({ success: true, data: rows, count: rows.length, total, page, pageSize: PAGE_SIZE });
  })
);

// POST /api/admin/routes/:id/disable — forced takedown: private, unreachable for readers, creator cannot undo
router.post(
  "/routes/:id/disable",
  wrap(async (req, res) => {
    const packetId = parseId(req.params.id);
    const reason = readReason(req.body?.reason);
    if (packetId === null) return fail(res, 400, "INVALID_ID", "路线 ID 无效");
    if (!reason) return fail(res, 400, "REASON_REQUIRED", "请填写下架原因（2–500 字）");

    const outcome = await AppDataSource.transaction(async (manager) => {
      const [packet] = await manager.query(
        `SELECT id, user_id AS "userId", share_type AS "shareType", is_public AS "isPublic",
                admin_disabled_at AS "adminDisabledAt"
         FROM packet WHERE id = $1 FOR UPDATE`,
        [packetId]
      );
      if (!packet) return "NOT_FOUND";
      if (packet.adminDisabledAt) return "ALREADY";
      await manager.query(
        `UPDATE packet
         SET admin_disabled_at = NOW(), admin_disabled_reason = $2, admin_disabled_by = $3,
             is_public = false, share_type = 'private'
         WHERE id = $1`,
        [packetId, reason, req.admin!.email]
      );
      await audit(manager, req, {
        action: "route_disable",
        targetType: "route",
        targetId: packetId,
        detail: { userId: packet.userId, before: { shareType: packet.shareType, isPublic: packet.isPublic } },
        reason,
      });
      return "OK";
    });

    if (outcome === "NOT_FOUND") return fail(res, 404, "ROUTE_NOT_FOUND", "路线不存在");
    if (outcome === "ALREADY") return fail(res, 409, "ALREADY_DISABLED", "该路线已下架");
    res.json({ success: true, data: { id: packetId, disabled: true } });
  })
);

// POST /api/admin/routes/:id/enable — lift a takedown; the route stays private until its creator publishes it
router.post(
  "/routes/:id/enable",
  wrap(async (req, res) => {
    const packetId = parseId(req.params.id);
    const reason = readReason(req.body?.reason);
    if (packetId === null) return fail(res, 400, "INVALID_ID", "路线 ID 无效");
    if (!reason) return fail(res, 400, "REASON_REQUIRED", "请填写解除原因（2–500 字）");

    const outcome = await AppDataSource.transaction(async (manager) => {
      const [packet] = await manager.query(
        `SELECT id, user_id AS "userId", admin_disabled_at AS "adminDisabledAt" FROM packet WHERE id = $1 FOR UPDATE`,
        [packetId]
      );
      if (!packet) return "NOT_FOUND";
      if (!packet.adminDisabledAt) return "NOT_DISABLED";
      await manager.query(
        `UPDATE packet SET admin_disabled_at = NULL, admin_disabled_reason = NULL, admin_disabled_by = NULL WHERE id = $1`,
        [packetId]
      );
      await audit(manager, req, {
        action: "route_enable",
        targetType: "route",
        targetId: packetId,
        detail: { userId: packet.userId },
        reason,
      });
      return "OK";
    });

    if (outcome === "NOT_FOUND") return fail(res, 404, "ROUTE_NOT_FOUND", "路线不存在");
    if (outcome === "NOT_DISABLED") return fail(res, 409, "NOT_DISABLED", "该路线没有被下架");
    res.json({ success: true, data: { id: packetId, disabled: false } });
  })
);

// ─── Feedback ───────────────────────────────────────────────────────────────

const FEEDBACK_STATUSES = ["open", "accepted", "resolved"] as const;
type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

// GET /api/admin/feedback?status=all|unresolved|open|accepted|resolved&q=&page=
router.get(
  "/feedback",
  wrap(async (req, res) => {
    const page = pageOf(req);
    const pattern = likePattern(req.query.q);
    const status = String(req.query.status || "all");
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (pattern) {
      params.push(pattern);
      conditions.push(
        `(f.content ILIKE $1 OR ua.username_lower LIKE LOWER($1) OR f.user_id ILIKE $1 OR ua.uid::text LIKE $1 OR ui.email ILIKE $1)`
      );
    }
    if (status === "unresolved") conditions.push(`f.status <> 'resolved'`);
    else if ((FEEDBACK_STATUSES as readonly string[]).includes(status)) {
      params.push(status);
      conditions.push(`f.status = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const joins = `
      LEFT JOIN user_accounts ua ON ua.user_id = f.user_id
      LEFT JOIN creator_profiles cp ON cp.user_id = f.user_id
      LEFT JOIN user_identities ui ON ui.provider = 'auth0' AND ui.provider_user_id = f.user_id`;

    const [rows, [{ total }]] = await Promise.all([
      AppDataSource.query(
        `SELECT f.id, f.user_id AS "userId", ua.uid::int AS "uid", ua.username,
                NULLIF(cp.display_name, '') AS "displayName", ui.email,
                f.content, f.page_path AS "pagePath", f.status, f.created_at AS "createdAt",
                f.accepted_at AS "acceptedAt", f.resolved_at AS "resolvedAt", f.updated_by AS "updatedBy"
         FROM user_feedback f ${joins}
         ${where}
         ORDER BY (f.status = 'resolved'), f.created_at DESC, f.id DESC
         LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
        params
      ),
      AppDataSource.query(`SELECT COUNT(*)::int AS total FROM user_feedback f ${joins} ${where}`, params),
    ]);
    res.json({ success: true, data: rows, count: rows.length, total, page, pageSize: PAGE_SIZE });
  })
);

// POST /api/admin/feedback/:id/status — { status: accepted | resolved }. Only moves forward:
// open → accepted → resolved (open → resolved is allowed); resolved is final.
router.post(
  "/feedback/:id/status",
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    const next = req.body?.status as FeedbackStatus;
    if (id === null) return fail(res, 400, "INVALID_ID", "反馈 ID 无效");
    if (next !== "accepted" && next !== "resolved") return fail(res, 400, "INVALID_STATUS", "状态无效");

    const outcome = await AppDataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `SELECT id, user_id AS "userId", status FROM user_feedback WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (!row) return { error: "NOT_FOUND" as const };
      const order: FeedbackStatus[] = ["open", "accepted", "resolved"];
      if (order.indexOf(next) <= order.indexOf(row.status)) return { error: "NOT_FORWARD" as const, status: row.status };
      const [updated] = await manager.query(
        `UPDATE user_feedback
         SET status = $2, updated_by = $3,
             accepted_at = CASE WHEN $2 = 'accepted' THEN NOW() ELSE accepted_at END,
             resolved_at = CASE WHEN $2 = 'resolved' THEN NOW() ELSE resolved_at END
         WHERE id = $1
         RETURNING id, status, accepted_at AS "acceptedAt", resolved_at AS "resolvedAt", updated_by AS "updatedBy"`,
        [id, next, req.admin!.email]
      );
      await audit(manager, req, {
        action: next === "accepted" ? "feedback_accept" : "feedback_resolve",
        targetType: "feedback",
        targetId: id,
        detail: { userId: row.userId, before: row.status, after: next },
      });
      return { updated };
    });

    if ("error" in outcome) {
      return outcome.error === "NOT_FOUND"
        ? fail(res, 404, "FEEDBACK_NOT_FOUND", "反馈不存在")
        : fail(res, 409, "STATUS_NOT_FORWARD", "这条反馈已处于该状态或更靠后的状态");
    }
    res.json({ success: true, data: outcome.updated });
  })
);

// ─── Admins ─────────────────────────────────────────────────────────────────

router.get(
  "/admins",
  wrap(async (_req, res) => {
    const superEmails = getSuperAdminEmails();
    const rows = await AppDataSource.query(
      `SELECT id, email_lower AS "email", role, user_id IS NOT NULL AS "signedIn",
              created_by AS "createdBy", created_at AS "createdAt", last_login_at AS "lastLoginAt"
       FROM admin_users ORDER BY role DESC, created_at ASC`
    );
    res.json({
      success: true,
      data: rows.map((row: any) => ({
        ...row,
        role: row.role === "super" || superEmails.has(row.email) ? "super" : "admin",
        fromEnv: superEmails.has(row.email),
      })),
    });
  })
);

// POST /api/admin/admins — { email, role } (super admins only). The person signs in with this verified email.
router.post(
  "/admins",
  requireSuperAdmin,
  wrap(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const role: AdminRole = req.body?.role === "super" ? "super" : "admin";
    if (!EMAIL_PATTERN.test(email) || email.length > 254) return fail(res, 400, "INVALID_EMAIL", "邮箱格式不正确");

    const created = await AppDataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `INSERT INTO admin_users (email_lower, role, created_by) VALUES ($1, $2, $3)
         ON CONFLICT (email_lower) DO NOTHING
         RETURNING id, email_lower AS "email", role`,
        [email, role, req.admin!.email]
      );
      if (row) await audit(manager, req, { action: "admin_add", targetType: "admin", targetId: email, detail: { role } });
      return row;
    });
    if (!created) return fail(res, 409, "ADMIN_EXISTS", "该邮箱已是管理员");
    res.status(201).json({ success: true, data: created });
  })
);

router.delete(
  "/admins/:id",
  requireSuperAdmin,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return fail(res, 400, "INVALID_ID", "管理员 ID 无效");
    if (id === req.admin!.id) return fail(res, 409, "CANNOT_REMOVE_SELF", "不能删除自己");

    const outcome = await AppDataSource.transaction(async (manager) => {
      const [row] = await manager.query(`SELECT id, email_lower AS "email", role FROM admin_users WHERE id = $1 FOR UPDATE`, [id]);
      if (!row) return "NOT_FOUND";
      if (getSuperAdminEmails().has(row.email)) return "FROM_ENV";
      await manager.query(`DELETE FROM admin_users WHERE id = $1`, [id]);
      await audit(manager, req, { action: "admin_remove", targetType: "admin", targetId: row.email, detail: { role: row.role } });
      return "OK";
    });
    if (outcome === "NOT_FOUND") return fail(res, 404, "ADMIN_NOT_FOUND", "管理员不存在");
    if (outcome === "FROM_ENV") {
      return fail(res, 409, "ADMIN_FROM_ENV", "该超级管理员来自后端环境变量 ADMIN_SUPER_EMAILS，需在 Vercel 里移除");
    }
    res.json({ success: true, data: { id } });
  })
);

// ─── Audit log ──────────────────────────────────────────────────────────────

router.get(
  "/audit-log",
  wrap(async (req, res) => {
    const page = pageOf(req);
    const rows = await AppDataSource.query(
      `SELECT id, admin_email AS "adminEmail", action, target_type AS "targetType", target_id AS "targetId",
              detail, reason, created_at AS "createdAt"
       FROM admin_audit_log ORDER BY created_at DESC, id DESC
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`
    );
    res.json({ success: true, data: rows, count: rows.length, page, pageSize: PAGE_SIZE });
  })
);

export default router;
