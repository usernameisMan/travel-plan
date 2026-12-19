import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { AppDataSource } from "../../lib/data-source";

// Admin console sessions: an Auth0 sign-in is exchanged (POST /api/admin/session) for a short-lived
// HS256 token signed with ADMIN_TOKEN_SECRET. Every request re-reads admin_users, so removing an
// admin takes effect at once.

export type AdminRole = "super" | "admin";

export interface AdminIdentity {
  id: number;
  email: string;
  userId: string;
  role: AdminRole;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AdminIdentity;
    }
  }
}

export const ADMIN_TOKEN_TTL_SECONDS = 8 * 60 * 60;
const MIN_SECRET_LENGTH = 32;

/** The signing secret, or null when the admin console is not configured */
export function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_TOKEN_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

/** Emails that are always super admins; read from the environment only (this repository is public) */
export function getSuperAdminEmails(): Set<string> {
  return new Set(
    (process.env.ADMIN_SUPER_EMAILS || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

/** Human-readable reason the admin console is not configured, or null when it is. Never includes values. */
export function adminConfigProblem(): string | null {
  const problems: string[] = [];
  const rawSecret = process.env.ADMIN_TOKEN_SECRET?.trim();
  if (!rawSecret) problems.push("缺少 ADMIN_TOKEN_SECRET");
  else if (rawSecret.length < MIN_SECRET_LENGTH)
    problems.push(`ADMIN_TOKEN_SECRET 太短（至少 ${MIN_SECRET_LENGTH} 个字符）`);
  if (getSuperAdminEmails().size === 0) problems.push("缺少 ADMIN_SUPER_EMAILS");
  if (problems.length === 0) return null;
  // The variables are read by the backend at runtime, not by the admin console's static site
  return `管理后台尚未配置：${problems.join("；")}。请在后端 Vercel 项目（travel-plan-server-less-node）的 Production 环境设置这些变量，然后重新部署后端（Redeploy）`;
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

function hmac(secret: string, data: string): Buffer {
  return crypto.createHmac("sha256", secret).update(data).digest();
}

interface AdminTokenPayload {
  typ: "admin";
  aid: number;
  sub: string;
  iat: number;
  exp: number;
}

export function signAdminToken(admin: { id: number; userId: string }): { token: string; expiresAt: Date } {
  const secret = getAdminSecret();
  if (!secret) throw new Error("ADMIN_TOKEN_SECRET is not configured");
  const iat = Math.floor(Date.now() / 1000);
  const payload: AdminTokenPayload = { typ: "admin", aid: admin.id, sub: admin.userId, iat, exp: iat + ADMIN_TOKEN_TTL_SECONDS };
  const head = `${base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64url(JSON.stringify(payload))}`;
  return { token: `${head}.${base64url(hmac(secret, head))}`, expiresAt: new Date(payload.exp * 1000) };
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const secret = getAdminSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = hmac(secret, `${header}.${body}`);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const head = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (head?.alg !== "HS256") return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AdminTokenPayload;
    if (payload.typ !== "admin" || !Number.isInteger(payload.aid) || typeof payload.sub !== "string") return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Accepts only an admin console token from a person who is still in admin_users */
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!getAdminSecret()) {
    return res
      .status(503)
      .json({ success: false, code: "ADMIN_NOT_CONFIGURED", message: adminConfigProblem() || "管理后台尚未配置" });
  }
  const header = req.headers.authorization || "";
  const payload = header.startsWith("Bearer ") ? verifyAdminToken(header.slice(7).trim()) : null;
  if (!payload) {
    return res.status(401).json({ success: false, code: "ADMIN_SESSION_INVALID", message: "登录已失效，请重新登录" });
  }
  const [row] = await AppDataSource.query(
    `SELECT id, email_lower AS "email", user_id AS "userId", role FROM admin_users WHERE id = $1 AND user_id = $2`,
    [payload.aid, payload.sub]
  );
  if (!row) {
    return res.status(403).json({ success: false, code: "NOT_ADMIN", message: "你已不是管理员" });
  }
  // A super admin listed in the environment stays super even if the row was edited
  const role: AdminRole = row.role === "super" || getSuperAdminEmails().has(row.email) ? "super" : "admin";
  req.admin = { id: Number(row.id), email: row.email, userId: row.userId, role };
  next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.admin?.role !== "super") {
    return res.status(403).json({ success: false, code: "SUPER_ADMIN_ONLY", message: "只有超级管理员可以执行此操作" });
  }
  next();
}
