import * as crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { AppDataSource } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

// Letters, digits, underscore and CJK; 2–20 characters. Matching ignores case.
export const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;

export interface UserAccount {
  userId: string;
  username: string;
  displayName: string;
}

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
function suggestUsername(user: Request["user"]): string {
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

function publicDisplayName(user: Request["user"]): string {
  const raw = String(user?.name || user?.nickname || "").trim();
  return looksLikeEmail(raw) ? "" : raw.slice(0, 80);
}

const knownUsers = new Set<string>();
const MAX_KNOWN_USERS = 5000;

/** Creates the account with a free username the first time a user is seen. */
export async function ensureUserAccount(user: Request["user"]): Promise<UserAccount | null> {
  const userId = user?.sub;
  if (!userId) return null;
  await ensureCreatorTables();

  const [existing] = await AppDataSource.query(
    `SELECT user_id AS "userId", username, display_name AS "displayName" FROM user_accounts WHERE user_id = $1`,
    [userId]
  );
  if (existing) return existing;

  const base = suggestUsername(user);
  const displayName = publicDisplayName(user);
  // Try the plain name first, then add a numeric suffix on collision
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const username = attempt === 0 ? base : `${base.slice(0, 14)}${crypto.randomInt(1000, 999999)}`;
    const rows = await AppDataSource.query(
      `INSERT INTO user_accounts (user_id, username, username_lower, display_name)
       VALUES ($1, $2, LOWER($2), $3)
       ON CONFLICT DO NOTHING
       RETURNING user_id AS "userId", username, display_name AS "displayName"`,
      [userId, username, displayName]
    );
    if (rows[0]) return rows[0];
    // Another request may have created this user's account meanwhile
    const [raced] = await AppDataSource.query(
      `SELECT user_id AS "userId", username, display_name AS "displayName" FROM user_accounts WHERE user_id = $1`,
      [userId]
    );
    if (raced) return raced;
  }
  throw new Error("Could not allocate a username");
}

/** Makes sure every signed-in user can be found by username. Never blocks the request on failure. */
export async function trackUserAccount(req: Request, _res: Response, next: NextFunction) {
  const userId = req.user?.sub;
  if (userId && !knownUsers.has(userId) && AppDataSource.isInitialized) {
    try {
      await ensureUserAccount(req.user);
      if (knownUsers.size >= MAX_KNOWN_USERS) knownUsers.clear();
      knownUsers.add(userId);
    } catch (err) {
      console.error("[accounts] could not create user account:", err);
    }
  }
  next();
}

export async function findUserByUsername(raw: unknown): Promise<UserAccount | null> {
  const username = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(username)) return null;
  await ensureCreatorTables();
  const [row] = await AppDataSource.query(
    `SELECT a.user_id AS "userId", a.username,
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
       RETURNING user_id AS "userId", username, display_name AS "displayName"`,
      [userId, username]
    );
    if (!rows?.[0]) throw new UsernameError(404, "ACCOUNT_NOT_FOUND", "账号不存在，请刷新后重试");
    return rows[0];
  } catch (err: any) {
    if (err?.code === "23505") throw new UsernameError(409, "USERNAME_TAKEN", "该用户名已被使用");
    throw err;
  }
}
