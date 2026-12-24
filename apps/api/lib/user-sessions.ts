import * as crypto from "crypto";
import type { Request } from "express";
import { AppDataSource, initializeDatabase } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

// Our own sign-in sessions, for sign-in methods that do not go through Auth0 (the WeChat mini program
// and phone numbers on the website). The token names a row of user_identities, not an account: the account is looked up on every
// request, so moving the identity to another account (account migration) takes effect at once.

/** Auth0 access tokens are JWTs and start with "eyJ", so the prefix tells the two kinds apart */
const TOKEN_PREFIX = "ppgs";
const MIN_SECRET_LENGTH = 32;
/** The mini program signs in again silently, so its sessions can be short */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
/** On the website a new sign-in costs a text message; an active visitor's session is renewed (api/auth.ts) */
export const WEB_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** The signing secret, or null when our own sessions are not configured */
export function getSessionSecret(): string | null {
  const secret = process.env.SESSION_TOKEN_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export class SessionInvalidError extends Error {
  status = 401;
  constructor() {
    super("登录已失效，请重新登录");
  }
}

interface SessionPayload {
  /** user_identities.id */
  iid: number;
  exp: number;
}

const sign = (secret: string, body: string) =>
  crypto.createHmac("sha256", secret).update(`${TOKEN_PREFIX}.${body}`).digest();

export function signSessionToken(identityId: number, ttlSeconds = SESSION_TTL_SECONDS): { token: string; expiresAt: Date } {
  const secret = getSessionSecret();
  if (!secret) throw new Error("SESSION_TOKEN_SECRET is not configured");
  const payload: SessionPayload = { iid: identityId, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    token: `${TOKEN_PREFIX}.${body}.${sign(secret, body).toString("base64url")}`,
    expiresAt: new Date(payload.exp * 1000),
  };
}

/** The request's own-session token, or null when it carries none (or an Auth0 token) */
export function readSessionToken(req: Request): string | null {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  return token.startsWith(`${TOKEN_PREFIX}.`) ? token : null;
}

function verifySessionToken(token: string): SessionPayload | null {
  const secret = getSessionSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const expected = sign(secret, parts[1]);
  const given = Buffer.from(parts[2], "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as SessionPayload;
    if (!Number.isInteger(payload.iid) || typeof payload.exp !== "number") return null;
    return payload.exp * 1000 > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

/** user_identities.id of the request's own session, or null when it has no valid one */
export function readSessionIdentity(req: Request): number | null {
  const token = readSessionToken(req);
  return (token && verifySessionToken(token)?.iid) || null;
}

/** The account the token signs in to. Throws SessionInvalidError when it signs in to none. */
export async function resolveSessionUser(token: string): Promise<{ sub: string }> {
  const payload = verifySessionToken(token);
  if (!payload) throw new SessionInvalidError();
  // Runs before the routes' own database check, so a cold start has to connect here
  await initializeDatabase(3, 1500);
  await ensureCreatorTables();
  const [row] = await AppDataSource.query(
    `SELECT a.user_id AS "userId"
     FROM user_identities i JOIN user_accounts a ON a.uid = i.uid
     WHERE i.id = $1`,
    [payload.iid]
  );
  if (!row) throw new SessionInvalidError();
  return { sub: row.userId };
}
