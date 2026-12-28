import * as crypto from "crypto";
import { promisify } from "util";
import { AppDataSource } from "./data-source";
import { USERNAME_PATTERN, normalizeUsername } from "./user-accounts";

// A password of our own, for signing in to the mini program with the username. Auth0 keeps the passwords
// of email accounts to itself, so everyone sets this one on the website. It is a sign-in identity of its
// own (provider "password"), so account merges carry it along and its sessions can be ended with it.

export const PASSWORD_PROVIDER = "password";
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

const scrypt = promisify(crypto.scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const KEY_LENGTH = 32;

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function matches(password: string, stored: string): Promise<boolean> {
  const [, salt, key] = stored.split("$");
  const expected = Buffer.from(key, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), KEY_LENGTH);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Checked when there is no account or no password, so the answer takes as long as for a wrong one */
const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(KEY_LENGTH).toString("base64")}`;

export const isAcceptablePassword = (raw: unknown): raw is string =>
  typeof raw === "string" && raw.length >= PASSWORD_MIN_LENGTH && raw.length <= PASSWORD_MAX_LENGTH;

/** Sets or replaces the password and ends the sessions that were started with the old one */
export async function setPassword(userId: string, password: string): Promise<void> {
  const secretHash = await hashPassword(password);
  await AppDataSource.transaction(async (manager) => {
    const [account] = await manager.query(`SELECT uid FROM user_accounts WHERE user_id = $1 FOR UPDATE`, [userId]);
    if (!account) throw new Error("No account to set a password for");
    const old = `SELECT id FROM user_identities WHERE uid = $1 AND provider = $2`;
    await manager.query(`DELETE FROM login_sessions WHERE identity_id IN (${old})`, [account.uid, PASSWORD_PROVIDER]);
    await manager.query(`DELETE FROM user_identities WHERE uid = $1 AND provider = $2`, [account.uid, PASSWORD_PROVIDER]);
    await manager.query(
      `INSERT INTO user_identities (uid, provider, provider_user_id, connection, secret_hash, synced_at)
       VALUES ($1, $2, $3, $2, $4, NOW())`,
      [account.uid, PASSWORD_PROVIDER, crypto.randomUUID(), secretHash]
    );
  });
}

/** user_identities.id to start a session for, or null when the two do not belong together */
export async function checkPassword(rawUsername: unknown, password: unknown): Promise<number | null> {
  const username = normalizeUsername(rawUsername);
  // Two passwords can meet on one account after an admin migration: the newer one counts
  const [row] = USERNAME_PATTERN.test(username)
    ? await AppDataSource.query(
        `SELECT i.id, i.secret_hash AS "secretHash"
         FROM user_accounts a JOIN user_identities i ON i.uid = a.uid AND i.provider = $2
         WHERE a.username_lower = LOWER($1)
         ORDER BY i.synced_at DESC LIMIT 1`,
        [username, PASSWORD_PROVIDER]
      )
    : [];
  const acceptable = isAcceptablePassword(password);
  const ok = await matches(acceptable ? password : "", row?.secretHash || DUMMY_HASH);
  if (!ok || !row?.secretHash || !acceptable) return null;
  await AppDataSource.query(`UPDATE user_identities SET last_login_at = NOW() WHERE id = $1`, [row.id]);
  return Number(row.id);
}
