import * as crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { AppDataSource } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

// Letters, digits, underscore and CJK; 2–20 characters. Matching ignores case.
export const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;

export interface UserAccount {
  userId: string;
  /** Our own numeric user ID; null only for rows read before the column was filled */
  uid: number | null;
  username: string;
  displayName: string;
}

/** What GET /me/account returns: the name shown big on the profile page and our own user ID */
export interface MyAccount {
  uid: number | null;
  username: string;
  /** The editable name (same field as the creator nickname); empty when never set */
  displayName: string;
  /** Fallback name from the sign-in provider, empty when it looks like an email */
  providerName: string;
  /** The ways this account can be signed in to: auth0, phone, password, wechat_mp */
  signIns: string[];
}

const ACCOUNT_COLUMNS = `user_id AS "userId", uid::int AS "uid", username, display_name AS "displayName"`;
export const MAX_DISPLAY_NAME_LENGTH = 40;

export class UsernameError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function normalizeUsername(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().replace(/^@/, "") : "";
}

// Auth0 fills name and nickname from the email for password sign-ups; never let that become public
const looksLikeEmail = (raw: unknown) => typeof raw === "string" && raw.includes("@");

/** A first username from the profile's nickname or name, or a random one when nothing usable is there */
function suggestUsername(user: Request["user"] | AuthProfile): string {
  const emailLocal = typeof user?.email === "string" ? user.email.toLowerCase().split("@")[0] : "";
  for (const raw of [user?.nickname, user?.name]) {
    if (!raw || looksLikeEmail(raw)) continue;
    const cleaned = String(raw)
      .replace(/[^A-Za-z0-9_一-龥]/g, "")
      .slice(0, 14);
    // A nickname equal to the email's local part would still reveal the address
    if (cleaned.length >= 2 && cleaned.toLowerCase() !== emailLocal) return cleaned;
  }
  return `user${crypto.randomInt(10_000_000, 99_999_999)}`;
}

function publicDisplayName(user: Request["user"] | AuthProfile): string {
  const raw = String(user?.name || user?.nickname || "").trim();
  return looksLikeEmail(raw) ? "" : raw.slice(0, 80);
}

/** The Auth0 profile from /userinfo; the access token for our API usually carries none of it */
export type AuthProfile = Record<string, any> & {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  nickname?: string;
  picture?: string;
};

// Refresh the mirror of a user's Auth0 profile at most this often
const PROFILE_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const AUTH_PROVIDER = "auth0";

const knownUsers = new Set<string>();
const MAX_KNOWN_USERS = 5000;
// One sync per user at a time: the profile page fires several requests at once
const syncsInFlight = new Map<string, Promise<void>>();

/** Asks Auth0 /userinfo with the user's own token. Null when that fails; never throws. */
export async function fetchAuthProfile(req: Request): Promise<AuthProfile | null> {
  const issuer = typeof req.auth?.payload?.iss === "string" ? req.auth.payload.iss : "";
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!issuer || !token) return null;
  try {
    const resp = await fetch(`${issuer.replace(/\/$/, "")}/userinfo`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return null;
    const info = (await resp.json()) as AuthProfile;
    return info && info.sub === req.user?.sub ? info : null;
  } catch (err) {
    console.warn("[accounts] could not read the Auth0 profile:", err);
    return null;
  }
}

/** Creates the account with a free username the first time a user is seen. */
export async function ensureUserAccount(
  user: Request["user"],
  profile?: AuthProfile | null
): Promise<UserAccount | null> {
  const userId = user?.sub;
  if (!userId) return null;
  await ensureCreatorTables();

  const [existing] = await AppDataSource.query(`SELECT ${ACCOUNT_COLUMNS} FROM user_accounts WHERE user_id = $1`, [
    userId,
  ]);
  if (existing) return existing;

  // The profile from /userinfo has the real name; the token alone usually does not
  const source = profile ? { ...profile, ...pickDefined(user) } : user;
  const base = suggestUsername(source);
  const displayName = publicDisplayName(source);
  // Try the plain name first, then add a numeric suffix on collision
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const username = attempt === 0 ? base : `${base.slice(0, 14)}${crypto.randomInt(1000, 999999)}`;
    const rows = await AppDataSource.query(
      `INSERT INTO user_accounts (user_id, username, username_lower, display_name)
       VALUES ($1, $2, LOWER($2), $3)
       ON CONFLICT DO NOTHING
       RETURNING ${ACCOUNT_COLUMNS}`,
      [userId, username, displayName]
    );
    if (rows[0]) return rows[0];
    // Another request may have created this user's account meanwhile
    const [raced] = await AppDataSource.query(`SELECT ${ACCOUNT_COLUMNS} FROM user_accounts WHERE user_id = $1`, [
      userId,
    ]);
    if (raced) return raced;
  }
  throw new Error("Could not allocate a username");
}

/** Token claims that are actually set, so they do not blank out the /userinfo values */
function pickDefined(user: Request["user"]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(user || {})) {
    if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

const str = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

/** Writes the mirror row for this Auth0 identity; profile fields are only overwritten when we have a profile */
async function saveIdentity(uid: number, sub: string, profile: AuthProfile | null) {
  const connection = sub.includes("|") ? sub.split("|")[0] : null;
  await AppDataSource.query(
    `INSERT INTO user_identities
       (uid, provider, provider_user_id, connection, email, email_verified, name, nickname, picture, profile,
        last_login_at, synced_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), CASE WHEN $11 THEN NOW() END)
     ON CONFLICT (provider, provider_user_id) DO UPDATE SET
       uid = EXCLUDED.uid,
       connection = EXCLUDED.connection,
       last_login_at = NOW(),
       email = CASE WHEN $11 THEN EXCLUDED.email ELSE user_identities.email END,
       email_verified = CASE WHEN $11 THEN EXCLUDED.email_verified ELSE user_identities.email_verified END,
       name = CASE WHEN $11 THEN EXCLUDED.name ELSE user_identities.name END,
       nickname = CASE WHEN $11 THEN EXCLUDED.nickname ELSE user_identities.nickname END,
       picture = CASE WHEN $11 THEN EXCLUDED.picture ELSE user_identities.picture END,
       profile = CASE WHEN $11 THEN EXCLUDED.profile ELSE user_identities.profile END,
       synced_at = CASE WHEN $11 THEN NOW() ELSE user_identities.synced_at END`,
    [
      uid,
      AUTH_PROVIDER,
      sub,
      connection,
      str(profile?.email, 320),
      typeof profile?.email_verified === "boolean" ? profile.email_verified : null,
      str(profile?.name, 200),
      str(profile?.nickname, 200),
      str(profile?.picture, 1000),
      profile ? JSON.stringify(profile) : null,
      Boolean(profile),
    ]
  );
}

/** Makes sure the account exists and the Auth0 profile mirror is fresh (at most one /userinfo call a day) */
async function syncUserAccount(req: Request): Promise<void> {
  const sub = req.user?.sub;
  if (!sub) return;
  await ensureCreatorTables();
  const [state] = await AppDataSource.query(
    `SELECT a.uid::int AS "uid", i.synced_at AS "syncedAt"
     FROM user_accounts a
     LEFT JOIN user_identities i ON i.provider = $2 AND i.provider_user_id = a.user_id
     WHERE a.user_id = $1`,
    [sub, AUTH_PROVIDER]
  );
  const fresh = state?.syncedAt && Date.now() - new Date(state.syncedAt).getTime() < PROFILE_SYNC_INTERVAL_MS;
  if (state?.uid && fresh) {
    await AppDataSource.query(
      `UPDATE user_identities SET last_login_at = NOW() WHERE provider = $1 AND provider_user_id = $2`,
      [AUTH_PROVIDER, sub]
    );
    return;
  }

  const profile = await fetchAuthProfile(req);
  const account = await ensureUserAccount(req.user, profile);
  if (account?.uid) await saveIdentity(account.uid, sub, profile);
}

/** Makes sure every signed-in user can be found by username and is mirrored. Never blocks the request on failure. */
export async function trackUserAccount(req: Request, _res: Response, next: NextFunction) {
  // Our own sessions (no req.auth) made their account at sign-in and have no Auth0 profile to mirror
  const userId = req.auth ? req.user?.sub : undefined;
  if (userId && !knownUsers.has(userId) && AppDataSource.isInitialized) {
    try {
      let sync = syncsInFlight.get(userId);
      if (!sync) {
        sync = syncUserAccount(req).finally(() => syncsInFlight.delete(userId));
        syncsInFlight.set(userId, sync);
      }
      await sync;
      if (knownUsers.size >= MAX_KNOWN_USERS) knownUsers.clear();
      knownUsers.add(userId);
    } catch (err) {
      console.error("[accounts] could not create user account:", err);
    }
  }
  next();
}

/**
 * Signs in an identity we checked ourselves (WeChat, phone), making its account the first time.
 * The account's user_id is `<userIdPrefix>|<random>` and never holds the provider's own ID.
 * Returns user_identities.id, which our sessions name.
 */
export async function signInIdentity(identity: {
  provider: string;
  providerUserId: string;
  userIdPrefix: string;
  profile?: Record<string, unknown> | null;
}): Promise<number> {
  const { provider, providerUserId, userIdPrefix, profile } = identity;
  const [known] = await AppDataSource.query(
    `SELECT i.id FROM user_identities i JOIN user_accounts a ON a.uid = i.uid
     WHERE i.provider = $1 AND i.provider_user_id = $2`,
    [provider, providerUserId]
  );
  if (known) {
    await AppDataSource.query(`UPDATE user_identities SET last_login_at = NOW() WHERE id = $1`, [known.id]);
    return Number(known.id);
  }

  const userId = `${userIdPrefix}|${crypto.randomUUID().replace(/-/g, "")}`;
  const account = await ensureUserAccount({ sub: userId });
  if (!account?.uid) throw new Error(`Could not create an account for the ${provider} user`);
  // Two first sign-ins at once: the identity keeps the account it already has
  const [row] = await AppDataSource.query(
    `INSERT INTO user_identities (uid, provider, provider_user_id, connection, profile, last_login_at, synced_at)
     VALUES ($1, $2, $3, $2, $4, NOW(), NOW())
     ON CONFLICT (provider, provider_user_id) DO UPDATE SET
       uid = CASE WHEN EXISTS (SELECT 1 FROM user_accounts a WHERE a.uid = user_identities.uid)
                  THEN user_identities.uid ELSE EXCLUDED.uid END,
       last_login_at = NOW()
     RETURNING id, uid::int AS "uid"`,
    [account.uid, provider, providerUserId, profile ? JSON.stringify(profile) : null]
  );
  if (row.uid !== account.uid) {
    await AppDataSource.query(`DELETE FROM user_accounts WHERE user_id = $1`, [userId]);
  }
  return Number(row.id);
}

/** The signed-in user's own account for the profile page */
export async function getMyAccount(user: Request["user"]): Promise<MyAccount | null> {
  const account = await ensureUserAccount(user);
  if (!account) return null;
  const [row] = await AppDataSource.query(
    `SELECT COALESCE(p.display_name, '') AS "displayName",
            COALESCE(NULLIF(i.name, ''), i.nickname, a.display_name, '') AS "providerName",
            ARRAY(SELECT DISTINCT s.provider FROM user_identities s WHERE s.uid = a.uid) AS "signIns"
     FROM user_accounts a
     LEFT JOIN creator_profiles p ON p.user_id = a.user_id
     LEFT JOIN user_identities i ON i.provider = $2 AND i.provider_user_id = a.user_id
     WHERE a.user_id = $1`,
    [account.userId, AUTH_PROVIDER]
  );
  const providerName = String(row?.providerName || "").trim();
  return {
    uid: account.uid ?? null,
    username: account.username,
    displayName: String(row?.displayName || "").trim(),
    providerName: looksLikeEmail(providerName) ? "" : providerName.slice(0, 80),
    signIns: row?.signIns || [],
  };
}

/** Sets the editable name. It is the same field as the creator nickname, so both pages stay in step. */
export async function setDisplayName(userId: string, raw: unknown): Promise<string> {
  if (typeof raw !== "string") throw new UsernameError(400, "INVALID_DISPLAY_NAME", "名字格式不对");
  const displayName = raw.replace(/\s+/g, " ").trim();
  if ([...displayName].length > MAX_DISPLAY_NAME_LENGTH) {
    throw new UsernameError(400, "INVALID_DISPLAY_NAME", `名字最多 ${MAX_DISPLAY_NAME_LENGTH} 个字`);
  }
  await ensureCreatorTables();
  await AppDataSource.query(
    `INSERT INTO creator_profiles (user_id, display_name, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
    [userId, displayName]
  );
  return displayName;
}

export async function findUserByUsername(raw: unknown): Promise<UserAccount | null> {
  const username = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(username)) return null;
  await ensureCreatorTables();
  const [row] = await AppDataSource.query(
    `SELECT a.user_id AS "userId", a.uid::int AS "uid", a.username,
            COALESCE(NULLIF(p.display_name, ''), a.display_name, '') AS "displayName"
     FROM user_accounts a
     LEFT JOIN creator_profiles p ON p.user_id = a.user_id
     WHERE a.username_lower = LOWER($1)`,
    [username]
  );
  return row || null;
}

export async function renameUser(userId: string, raw: unknown): Promise<UserAccount> {
  const username = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(username)) {
    throw new UsernameError(400, "INVALID_USERNAME", "用户名为 2–20 位字母、数字、下划线或中文");
  }
  await ensureCreatorTables();
  try {
    // TypeORM returns [rows, rowCount] for UPDATE on Postgres
    const [rows] = await AppDataSource.query(
      `UPDATE user_accounts SET username = $2, username_lower = LOWER($2), updated_at = NOW()
       WHERE user_id = $1
       RETURNING ${ACCOUNT_COLUMNS}`,
      [userId, username]
    );
    if (!rows?.[0]) throw new UsernameError(404, "ACCOUNT_NOT_FOUND", "账号不存在，请刷新后重试");
    return rows[0];
  } catch (err: any) {
    if (err?.code === "23505") throw new UsernameError(409, "USERNAME_TAKEN", "该用户名已被使用");
    throw err;
  }
}
