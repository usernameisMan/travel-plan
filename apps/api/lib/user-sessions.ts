import * as crypto from "crypto";
import type { Request } from "express";
import { AppDataSource, initializeDatabase } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

// Our own sign-in sessions, for sign-in methods that do not go through Auth0 (the WeChat mini program
// and phone numbers on the website). The token is random and login_sessions keeps only its hash, so there
// is no signing secret to configure and a leaked database lets nobody sign in. A session names a row of
// user_identities, not an account: the account is looked up on every request, so moving the identity to
// another account (account migration) takes effect at once.

/** Auth0 access tokens are JWTs and start with "eyJ", so the prefix tells the two kinds apart */
const TOKEN_PREFIX = "ppgs";
/** The mini program signs in again silently, so its sessions can be short */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
/** On the website a new sign-in costs a text message; an active visitor's session is renewed (api/auth.ts) */
export const WEB_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export class SessionInvalidError extends Error {
  status = 401;
  constructor() {
    super("登录已失效，请重新登录");
  }
}

/** A plain hash is enough: the token holds 256 random bits, so it cannot be guessed from its hash */
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export async function createSession(
  identityId: number,
  ttlSeconds = SESSION_TTL_SECONDS
): Promise<{ token: string; expiresAt: Date }> {
  const token = `${TOKEN_PREFIX}.${crypto.randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  await AppDataSource.query(`DELETE FROM login_sessions WHERE expires_at < NOW()`);
  await AppDataSource.query(`INSERT INTO login_sessions (token_hash, identity_id, expires_at) VALUES ($1, $2, $3)`, [
    hashToken(token),
    identityId,
    expiresAt,
  ]);
  return { token, expiresAt };
}

/** The request's own-session token, or null when it carries none (or an Auth0 token) */
export function readSessionToken(req: Request): string | null {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  return token.startsWith(`${TOKEN_PREFIX}.`) ? token : null;
}

/** user_identities.id of the request's own session, or null when it has no valid one */
export async function readSessionIdentity(req: Request): Promise<number | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  const [row] = await AppDataSource.query(
    `SELECT identity_id AS "identityId" FROM login_sessions WHERE token_hash = $1 AND expires_at > NOW()`,
    [hashToken(token)]
  );
  return row ? Number(row.identityId) : null;
}

/** Ends the request's own session, once another one has taken its place */
export async function endSession(req: Request): Promise<void> {
  const token = readSessionToken(req);
  if (token) await AppDataSource.query(`DELETE FROM login_sessions WHERE token_hash = $1`, [hashToken(token)]);
}

/** How the request's own session was signed in to (user_identities), or null for Auth0 tokens */
export async function readSessionSignIn(req: Request): Promise<{ identityId: number; provider: string } | null> {
  const identityId = await readSessionIdentity(req);
  if (identityId === null) return null;
  const [row] = await AppDataSource.query(`SELECT provider FROM user_identities WHERE id = $1`, [identityId]);
  return row ? { identityId, provider: row.provider } : null;
}

/** The account the token signs in to. Throws SessionInvalidError when it signs in to none. */
export async function resolveSessionUser(token: string): Promise<{ sub: string }> {
  // Runs before the routes' own database check, so a cold start has to connect here
  await initializeDatabase(3, 1500);
  await ensureCreatorTables();
  const [row] = await AppDataSource.query(
    `SELECT a.user_id AS "userId"
     FROM login_sessions s
     JOIN user_identities i ON i.id = s.identity_id
     JOIN user_accounts a ON a.uid = i.uid
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hashToken(token)]
  );
  if (!row) throw new SessionInvalidError();
  return { sub: row.userId };
}
