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
      // Tell the person what Auth0 said about their own login, so they can compare it with the admin list.
      // Only their own email goes back to them; the rule itself (verified email + listed) is unchanged.
      let message: string;
      if (!profile.email) {
        message =
          "该账号不是管理员：Auth0 没有返回这个登录的邮箱（登录方式可能没有提供邮箱），请换用邮箱登录的账号";
      } else if (!profile.emailVerified) {
        message = `该账号不是管理员，或邮箱还没有验证：Auth0 返回的邮箱是 ${profile.email}（未验证）。如果你已被添加为管理员，请先点开 Auth0 发到这个邮箱的验证邮件，然后退出再重新登录`;
      } else {
        message = `该账号不是管理员：Auth0 返回的邮箱是 ${profile.email}（已验证），不在管理员名单里。超级管理员请核对后端环境变量 ADMIN_SUPER_EMAILS 里的写法是否与它完全一致（改完要 Redeploy 后端）`;
      }
      return fail(res, 403, "NOT_ADMIN", message);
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

// ─── Announcements ──────────────────────────────────────────────────────────
// Publishing always adds a row, so an edit is a new version that everyone sees again. Versions are
// never changed in place.

// Same limits as apps/admin/src/views/AnnouncementsView.tsx
const ANNOUNCEMENT_TITLE_MAX = 60;
const ANNOUNCEMENT_CONTENT_MAX = 2000;

const ANNOUNCEMENT_COLUMNS = `id AS "version", title_zh AS "titleZh", content_zh AS "contentZh",
  title_en AS "titleEn", content_en AS "contentEn", published_at AS "publishedAt",
  published_by AS "publishedBy", withdrawn_at AS "withdrawnAt", withdrawn_by AS "withdrawnBy"`;

const readText = (raw: unknown) => (typeof raw === "string" ? raw.trim() : "");

// GET /api/admin/announcements?page= — every version, newest first
router.get(
  "/announcements",
  wrap(async (req, res) => {
    const page = pageOf(req);
    const [rows, [{ total, latestVersion }]] = await Promise.all([
      AppDataSource.query(
        `SELECT ${ANNOUNCEMENT_COLUMNS} FROM announcements
         ORDER BY id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`
      ),
      AppDataSource.query(`SELECT COUNT(*)::int AS total, MAX(id) AS "latestVersion" FROM announcements`),
    ]);
    res.json({ success: true, data: rows, count: rows.length, total, latestVersion, page, pageSize: PAGE_SIZE });
  })
);

// POST /api/admin/announcements — { titleZh, contentZh, titleEn?, contentEn? }: publish a new version
router.post(
  "/announcements",
  wrap(async (req, res) => {
    const titleZh = readText(req.body?.titleZh);
    const contentZh = readText(req.body?.contentZh);
    const titleEn = readText(req.body?.titleEn);
    const contentEn = readText(req.body?.contentEn);
    if (!titleZh || !contentZh) return fail(res, 400, "INVALID_ANNOUNCEMENT", "请填写中文标题和内容");
    if (Boolean(titleEn) !== Boolean(contentEn)) {
      return fail(res, 400, "INVALID_ANNOUNCEMENT", "英文标题和内容要么都填，要么都不填");
    }
    if (titleZh.length > ANNOUNCEMENT_TITLE_MAX || titleEn.length > ANNOUNCEMENT_TITLE_MAX) {
      return fail(res, 400, "INVALID_ANNOUNCEMENT", `标题最多 ${ANNOUNCEMENT_TITLE_MAX} 字`);
    }
    if (contentZh.length > ANNOUNCEMENT_CONTENT_MAX || contentEn.length > ANNOUNCEMENT_CONTENT_MAX) {
      return fail(res, 400, "INVALID_ANNOUNCEMENT", `内容最多 ${ANNOUNCEMENT_CONTENT_MAX} 字`);
    }

    const created = await AppDataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `INSERT INTO announcements (title_zh, content_zh, title_en, content_en, published_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${ANNOUNCEMENT_COLUMNS}`,
        [titleZh, contentZh, titleEn || null, contentEn || null, req.admin!.email]
      );
      await audit(manager, req, {
        action: "announcement_publish",
        targetType: "announcement",
        targetId: row.version,
        detail: { title: titleZh },
      });
      return row;
    });
    res.status(201).json({ success: true, data: created });
  })
);

// POST /api/admin/announcements/:version/withdraw — stop showing the current version. Older versions
// do not come back.
router.post(
  "/announcements/:version/withdraw",
  wrap(async (req, res) => {
    const version = parseId(req.params.version);
    if (version === null) return fail(res, 400, "INVALID_ID", "公告版本无效");

    const outcome = await AppDataSource.transaction(async (manager) => {
      const [latest] = await manager.query(
        `SELECT id, title_zh AS "titleZh", withdrawn_at AS "withdrawnAt"
         FROM announcements ORDER BY id DESC LIMIT 1 FOR UPDATE`
      );
      if (!latest || latest.id !== version || latest.withdrawnAt) return "NOT_CURRENT";
      await manager.query(`UPDATE announcements SET withdrawn_at = NOW(), withdrawn_by = $2 WHERE id = $1`, [
        version,
        req.admin!.email,
      ]);
      await audit(manager, req, {
        action: "announcement_withdraw",
        targetType: "announcement",
        targetId: version,
        detail: { title: latest.titleZh },
      });
      return "OK";
    });
    if (outcome === "NOT_CURRENT") {
      return fail(res, 409, "NOT_CURRENT", "这个版本已不是正在展示的公告，请刷新后再看");
    }
    res.json({ success: true, data: { version } });
  })
);

// ─── Account migration ──────────────────────────────────────────────────────
// Business tables key on the Auth0 ID (sub), so a new Auth0 login (e.g. after moving to another Auth0
// tenant) starts with an empty account. Super admins can move everything from the old ID to the new
// one. Running it again is harmless: the old ID has nothing left, so every count is 0.

interface UserColumn {
  table: string;
  column: string;
  label: string;
}

// Plain references: rewritten in place
const PLAIN_USER_COLUMNS: UserColumn[] = [
  { table: "packet", column: "user_id", label: "路线" },
  { table: "marker", column: "user_id", label: "站点" },
  { table: "packet_favorites", column: "user_id", label: "收藏" },
  { table: "packet_purchase", column: "user_id", label: "解锁记录" },
  { table: "packet_share_access", column: "visitor_user_id", label: "免费分享打开记录" },
  { table: "orders", column: "buyer_id", label: "订单（买家）" },
  { table: "orders", column: "seller_id", label: "订单（创作者）" },
  { table: "guide_redeem_codes", column: "creator_id", label: "生成的分享码" },
  { table: "guide_redeem_codes", column: "used_by", label: "兑换的分享码" },
  { table: "credit_transactions", column: "user_id", label: "积分流水" },
  { table: "packet_contacts", column: "user_id", label: "路线联系方式" },
  { table: "guide_reviews", column: "user_id", label: "评价" },
  { table: "guide_clone_logs", column: "user_id", label: "保存副本记录" },
  { table: "quick_markers", column: "user_id", label: "快捷标记" },
  { table: "creator_grants", column: "creator_id", label: "直接授权（授出）" },
  { table: "creator_grants", column: "target_user_id", label: "直接授权（收到）" },
  { table: "ai_usage_logs", column: "user_id", label: "AI 用量记录" },
  { table: "user_referrals", column: "inviter_user_id", label: "邀请记录（邀请的）" },
];

// Under a unique key: merged into the new account's rows (see mergeUserRows)
const MERGED_USER_COLUMNS: UserColumn[] = [
  { table: "user_accounts", column: "user_id", label: "用户名和用户 ID（保留旧的）" },
  { table: "creator_profiles", column: "user_id", label: "创作者名片（旧的优先）" },
  { table: "user_code_credits", column: "user_id", label: "积分余额（相加）" },
  { table: "ai_wallets", column: "user_id", label: "AI 点数（相加）" },
  { table: "ai_daily_usage", column: "user_id", label: "每日免费 AI 次数（取较大值）" },
  { table: "creator_subscriptions", column: "user_id", label: "阅读订阅（订阅的）" },
  { table: "creator_subscriptions", column: "creator_id", label: "阅读订阅（被订阅的）" },
  { table: "user_friends", column: "user_id", label: "好友（我加的）" },
  { table: "user_friends", column: "friend_id", label: "好友（加我的）" },
  { table: "user_feedback", column: "user_id", label: "反馈" },
  { table: "user_referrals", column: "invitee_user_id", label: "邀请记录（被邀请，旧的优先）" },
  { table: "announcement_reads", column: "user_id", label: "公告已读（取较新版本）" },
  { table: "route_stamps", column: "user_id", label: "到过章（两边合并）" },
];

const ALL_USER_COLUMNS = [...PLAIN_USER_COLUMNS, ...MERGED_USER_COLUMNS];

function readAuthId(raw: unknown): string | null {
  const id = typeof raw === "string" ? raw.trim() : "";
  return id.length > 0 && id.length <= 200 && !/\s/.test(id) ? id : null;
}

function readMigrationIds(body: any): { from: string; to: string } | { error: string } {
  const from = readAuthId(body?.fromUserId);
  const to = readAuthId(body?.toUserId);
  if (!from || !to) return { error: "请填写旧 Auth0 ID 和新 Auth0 ID" };
  if (from === to) return { error: "旧 Auth0 ID 和新 Auth0 ID 不能相同" };
  return { from, to };
}

async function accountSummary(manager: EntityManager, userId: string) {
  const [row] = await manager.query(
    `SELECT ua.uid::int AS "uid", ua.username, ui.email
     FROM (SELECT $1::text AS user_id) ids
     LEFT JOIN user_accounts ua ON ua.user_id = ids.user_id
     LEFT JOIN user_identities ui ON ui.provider = 'auth0' AND ui.provider_user_id = ids.user_id`,
    [userId]
  );
  return { userId, uid: row?.uid ?? null, username: row?.username ?? null, email: row?.email ?? null };
}

/** How many rows of each table reference this Auth0 ID. Table and column names are constants above. */
async function countUserRows(manager: EntityManager, userId: string) {
  const rows = await manager.query(
    ALL_USER_COLUMNS.map(
      ({ table, column }, index) =>
        `SELECT ${index} AS "index", COUNT(*)::int AS "rows" FROM ${table} WHERE ${column} = $1`
    ).join(" UNION ALL "),
    [userId]
  );
  const byIndex = new Map<number, number>(rows.map((row: any) => [Number(row.index), Number(row.rows)]));
  return ALL_USER_COLUMNS.map((col, index) => ({ ...col, rows: byIndex.get(index) ?? 0 }));
}

/** Moves the rows that sit under a unique key, merging them with what the new account already has */
async function mergeUserRows(manager: EntityManager, from: string, to: string, adminEmail: string) {
  // Keep the old username and user ID; every sign-in of the new account now points at the old user ID
  const [oldAccount] = await manager.query(`SELECT uid FROM user_accounts WHERE user_id = $1 FOR UPDATE`, [from]);
  if (oldAccount?.uid != null) {
    await manager.query(
      `UPDATE user_identities SET uid = $1
       WHERE (provider = 'auth0' AND provider_user_id = $2)
          OR uid = (SELECT uid FROM user_accounts WHERE user_id = $2)`,
      [oldAccount.uid, to]
    );
    await manager.query(`DELETE FROM user_accounts WHERE user_id = $1`, [to]);
    await manager.query(`UPDATE user_accounts SET user_id = $1, updated_at = NOW() WHERE user_id = $2`, [to, from]);
  }

  // The old creator profile wins when there is one
  await manager.query(
    `DELETE FROM creator_profiles WHERE user_id = $2 AND EXISTS (SELECT 1 FROM creator_profiles WHERE user_id = $1)`,
    [from, to]
  );
  await manager.query(`UPDATE creator_profiles SET user_id = $2, updated_at = NOW() WHERE user_id = $1`, [from, to]);

  // Balances add up
  await manager.query(
    `INSERT INTO user_code_credits (user_id, day_credits, perm_credits, total_day_purchased, total_perm_purchased, updated_at)
     SELECT $2, day_credits, perm_credits, total_day_purchased, total_perm_purchased, NOW()
     FROM user_code_credits WHERE user_id = $1
     ON CONFLICT (user_id) DO UPDATE SET
       day_credits = user_code_credits.day_credits + EXCLUDED.day_credits,
       perm_credits = user_code_credits.perm_credits + EXCLUDED.perm_credits,
       total_day_purchased = user_code_credits.total_day_purchased + EXCLUDED.total_day_purchased,
       total_perm_purchased = user_code_credits.total_perm_purchased + EXCLUDED.total_perm_purchased,
       updated_at = NOW()`,
    [from, to]
  );
  await manager.query(`DELETE FROM user_code_credits WHERE user_id = $1`, [from]);
  await manager.query(
    `INSERT INTO ai_wallets (user_id, points, total_points_added, updated_at)
     SELECT $2, points, total_points_added, NOW() FROM ai_wallets WHERE user_id = $1
     ON CONFLICT (user_id) DO UPDATE SET
       points = ai_wallets.points + EXCLUDED.points,
       total_points_added = ai_wallets.total_points_added + EXCLUDED.total_points_added,
       updated_at = NOW()`,
    [from, to]
  );
  await manager.query(`DELETE FROM ai_wallets WHERE user_id = $1`, [from]);

  // Free AI rounds used on the same day: the larger count
  await manager.query(
    `INSERT INTO ai_daily_usage (user_id, day, free_used)
     SELECT $2, day, free_used FROM ai_daily_usage WHERE user_id = $1
     ON CONFLICT (user_id, day) DO UPDATE SET free_used = GREATEST(ai_daily_usage.free_used, EXCLUDED.free_used)`,
    [from, to]
  );
  await manager.query(`DELETE FROM ai_daily_usage WHERE user_id = $1`, [from]);

  // Reading subscriptions: the later expiry wins; a subscription to oneself is dropped
  await manager.query(
    `INSERT INTO creator_subscriptions (user_id, creator_id, started_at, expires_at)
     SELECT $2, creator_id, started_at, expires_at FROM creator_subscriptions
     WHERE user_id = $1 AND creator_id NOT IN ($1, $2)
     ON CONFLICT (user_id, creator_id) DO UPDATE SET
       started_at = LEAST(creator_subscriptions.started_at, EXCLUDED.started_at),
       expires_at = GREATEST(creator_subscriptions.expires_at, EXCLUDED.expires_at)`,
    [from, to]
  );
  await manager.query(`DELETE FROM creator_subscriptions WHERE user_id = $1`, [from]);
  await manager.query(
    `INSERT INTO creator_subscriptions (user_id, creator_id, started_at, expires_at)
     SELECT user_id, $2, started_at, expires_at FROM creator_subscriptions
     WHERE creator_id = $1 AND user_id <> $2
     ON CONFLICT (user_id, creator_id) DO UPDATE SET
       started_at = LEAST(creator_subscriptions.started_at, EXCLUDED.started_at),
       expires_at = GREATEST(creator_subscriptions.expires_at, EXCLUDED.expires_at)`,
    [from, to]
  );
  await manager.query(`DELETE FROM creator_subscriptions WHERE creator_id = $1`, [from]);

  // Friends: duplicates and friending oneself are dropped
  await manager.query(
    `INSERT INTO user_friends (user_id, friend_id, created_at)
     SELECT $2, friend_id, created_at FROM user_friends WHERE user_id = $1 AND friend_id NOT IN ($1, $2)
     ON CONFLICT (user_id, friend_id) DO NOTHING`,
    [from, to]
  );
  await manager.query(`DELETE FROM user_friends WHERE user_id = $1`, [from]);
  await manager.query(
    `INSERT INTO user_friends (user_id, friend_id, created_at)
     SELECT user_id, $2, created_at FROM user_friends WHERE friend_id = $1 AND user_id <> $2
     ON CONFLICT (user_id, friend_id) DO NOTHING`,
    [from, to]
  );
  await manager.query(`DELETE FROM user_friends WHERE friend_id = $1`, [from]);

  // One unresolved feedback per user: if both have one, the old one is marked resolved first
  await manager.query(
    `UPDATE user_feedback SET status = 'resolved', resolved_at = COALESCE(resolved_at, NOW()), updated_by = $3
     WHERE user_id = $1 AND status <> 'resolved'
       AND EXISTS (SELECT 1 FROM user_feedback WHERE user_id = $2 AND status <> 'resolved')`,
    [from, to, adminEmail]
  );
  await manager.query(`UPDATE user_feedback SET user_id = $2 WHERE user_id = $1`, [from, to]);

  // Who invited this account: the old binding wins; an account that ends up inviting itself is dropped
  await manager.query(
    `DELETE FROM user_referrals WHERE invitee_user_id = $2 AND EXISTS (SELECT 1 FROM user_referrals WHERE invitee_user_id = $1)`,
    [from, to]
  );
  await manager.query(`UPDATE user_referrals SET invitee_user_id = $2 WHERE invitee_user_id = $1`, [from, to]);
  await manager.query(`DELETE FROM user_referrals WHERE invitee_user_id = $1 AND inviter_user_id = $1 AND rewarded_at IS NULL`, [to]);

  // Announcements already read on either account stay read
  await manager.query(
    `INSERT INTO announcement_reads (user_id, version, read_at)
     SELECT $2, version, read_at FROM announcement_reads WHERE user_id = $1
     ON CONFLICT (user_id) DO UPDATE SET version = GREATEST(announcement_reads.version, EXCLUDED.version)`,
    [from, to]
  );
  await manager.query(`DELETE FROM announcement_reads WHERE user_id = $1`, [from]);

  // Stops stamped on either account stay stamped
  await manager.query(
    `INSERT INTO route_stamps (packet_id, user_id, stop_ids, updated_at)
     SELECT packet_id, $2, stop_ids, updated_at FROM route_stamps WHERE user_id = $1
     ON CONFLICT (packet_id, user_id) DO UPDATE SET
       stop_ids = ARRAY(SELECT DISTINCT x FROM unnest(route_stamps.stop_ids || EXCLUDED.stop_ids) AS x),
       updated_at = GREATEST(route_stamps.updated_at, EXCLUDED.updated_at)`,
    [from, to]
  );
  await manager.query(`DELETE FROM route_stamps WHERE user_id = $1`, [from]);
}

// POST /api/admin/account-migration/preview — { fromUserId, toUserId } (super admins only). Changes nothing.
router.post(
  "/account-migration/preview",
  requireSuperAdmin,
  wrap(async (req, res) => {
    const ids = readMigrationIds(req.body);
    if ("error" in ids) return fail(res, 400, "INVALID_USER_ID", ids.error);
    const manager = AppDataSource.manager;
    const [from, to, counts] = await Promise.all([
      accountSummary(manager, ids.from),
      accountSummary(manager, ids.to),
      countUserRows(manager, ids.from),
    ]);
    const total = counts.reduce((sum, item) => sum + item.rows, 0);
    res.json({ success: true, data: { from, to, counts, total, targetReady: to.uid !== null } });
  })
);

// POST /api/admin/account-migration — { fromUserId, toUserId, reason } (super admins only)
router.post(
  "/account-migration",
  requireSuperAdmin,
  wrap(async (req, res) => {
    const ids = readMigrationIds(req.body);
    if ("error" in ids) return fail(res, 400, "INVALID_USER_ID", ids.error);
    const reason = readReason(req.body?.reason);
    if (!reason) return fail(res, 400, "REASON_REQUIRED", "请填写迁移原因（2–500 字）");

    const outcome = await AppDataSource.transaction(async (manager) => {
      // One migration at a time
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext('admin_account_migration'))`);
      const [target] = await manager.query(`SELECT 1 FROM user_accounts WHERE user_id = $1`, [ids.to]);
      if (!target) return { error: "TARGET_NOT_READY" as const };

      const before = await accountSummary(manager, ids.from);
      const counts = await countUserRows(manager, ids.from);
      const total = counts.reduce((sum, item) => sum + item.rows, 0);
      if (total === 0) return { counts, total };

      for (const { table, column } of PLAIN_USER_COLUMNS) {
        await manager.query(`UPDATE ${table} SET ${column} = $2 WHERE ${column} = $1`, [ids.from, ids.to]);
      }
      await mergeUserRows(manager, ids.from, ids.to, req.admin!.email);

      await audit(manager, req, {
        action: "account_migrate",
        targetType: "user",
        targetId: ids.to,
        detail: {
          from: ids.from,
          to: ids.to,
          keptUid: before.uid,
          rows: Object.fromEntries(counts.filter((c) => c.rows > 0).map((c) => [`${c.table}.${c.column}`, c.rows])),
        },
        reason,
      });
      return { counts, total };
    });

    if ("error" in outcome) {
      return fail(res, 409, "TARGET_NOT_READY", "新账号还没有登录过网站：请先用新账号登录一次 planpingo.site，再迁移");
    }
    res.json({ success: true, data: { ...outcome, to: await accountSummary(AppDataSource.manager, ids.to) } });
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
