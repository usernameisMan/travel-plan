import * as crypto from "crypto";
import type { EntityManager } from "typeorm";
import type { Request } from "express";
import { AppDataSource } from "./data-source";
import { RESEND_SECONDS } from "./aliyun-sms";

// Every text message costs money and anyone can ask for one, so sends and guesses are counted in
// phone_code_events. Rows hold keyed hashes of the number and the IP, and are deleted after a day.

/** user_identities.provider of phone sign-ins */
export const PHONE_PROVIDER = "phone";

/** Seconds to wait after a number's 1st, 2nd, and every later send within an hour */
const RESEND_WAITS = [RESEND_SECONDS, 120, 300];
const PHONE_HOURLY_SENDS = 5;
const PHONE_DAILY_SENDS = 10;
const IP_DAILY_SENDS = 60;
/** The whole site's cap for 24 hours, so an attack from many numbers cannot run up the bill */
const SITE_DAILY_SENDS = 300;
/**
 * Caps for BURST_MINUTES, so a script that keeps changing numbers cannot use up the day's messages at once.
 * The website reaches us through a Vercel rewrite, so visitors may share an IP here: keep the IP cap mild.
 */
const BURST_MINUTES = 10;
const IP_BURST_SENDS = 10;
const SITE_BURST_SENDS = 30;
const MAX_CHECKS = 5;
const CHECK_WINDOW_MINUTES = 10;
/** Password guesses from one IP, so one machine cannot walk through many usernames; mild, as above */
const IP_PASSWORD_CHECKS = 30;

const HASH_KEY_NAME = "phone_hash";
let cachedHashKey: string | null = null;

/**
 * The key of every hash below. It is made once, on first use, and kept in app_secrets so it moves with
 * the data. If phone accounts exist but their key does not (a partial migration), this throws: a new
 * key would silently give every returning user an empty account.
 */
async function getHashKey(): Promise<string> {
  if (cachedHashKey) return cachedHashKey;
  const readKey = () => AppDataSource.query(`SELECT value FROM app_secrets WHERE name = $1`, [HASH_KEY_NAME]);
  let [row] = await readKey();
  if (!row) {
    // Parallel first requests: one insert wins, and everyone reads that row back
    await AppDataSource.query(
      `INSERT INTO app_secrets (name, value)
       SELECT $1::text, $2::text
       WHERE NOT EXISTS (SELECT 1 FROM user_identities WHERE provider = $3)
       ON CONFLICT (name) DO NOTHING`,
      [HASH_KEY_NAME, crypto.randomBytes(32).toString("hex"), PHONE_PROVIDER]
    );
    [row] = await readKey();
  }
  if (!row) throw new Error("app_secrets has no phone_hash key but phone accounts exist; restore it from the old database");
  const key: string = row.value;
  cachedHashKey = key;
  return key;
}

async function keyedHash(kind: "phone" | "ip" | "login", value: string): Promise<string> {
  return crypto.createHmac("sha256", await getHashKey()).update(`${kind}:${value}`).digest("hex");
}

/** The only form in which a phone number is stored */
export const hashPhone = (phone: string) => keyedHash("phone", phone);

/** Counts password guesses for a username the way hashPhone does codes for a number */
export const hashLoginName = (username: string) => keyedHash("login", username.toLowerCase());

/** Vercel sets these headers itself, so a client cannot fake them */
export function hashClientIp(req: Request): Promise<string> {
  const header = req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "";
  return keyedHash("ip", String(header).split(",")[0].trim());
}

/** One count-then-insert at a time, so parallel requests cannot slip past a limit */
const withLock = <T>(run: (manager: EntityManager) => Promise<T>) =>
  AppDataSource.transaction(async (manager) => {
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext('phone_code_events'))`);
    return run(manager);
  });

export type SendSlot =
  /** retryAfter: seconds until this number may ask again */
  | { ok: true; id: number; retryAfter: number }
  | { ok: false; reason: "too_soon"; retryAfter: number }
  | { ok: false; reason: "phone_limit" | "burst_limit" | "site_limit" };

/** Counts a send before it happens. Give the slot back with releaseSend when no message went out. */
export function reserveSend(phoneHash: string, ipHash: string): Promise<SendSlot> {
  return withLock<SendSlot>(async (manager) => {
    await manager.query(`DELETE FROM phone_code_events WHERE created_at < NOW() - INTERVAL '1 day'`);
    const [n] = await manager.query(
      `SELECT COUNT(*)::int AS "site",
              COUNT(*) FILTER (WHERE ip_hash = $2)::int AS "ip",
              COUNT(*) FILTER (WHERE created_at > NOW() - make_interval(mins => $3::int))::int AS "siteBurst",
              COUNT(*) FILTER (WHERE ip_hash = $2 AND created_at > NOW() - make_interval(mins => $3::int))::int AS "ipBurst",
              COUNT(*) FILTER (WHERE phone_hash = $1)::int AS "phoneDay",
              COUNT(*) FILTER (WHERE phone_hash = $1 AND created_at > NOW() - INTERVAL '1 hour')::int AS "phoneHour",
              EXTRACT(EPOCH FROM NOW() - MAX(created_at) FILTER (WHERE phone_hash = $1))::float AS "sinceLast"
       FROM phone_code_events WHERE kind = 'send'`,
      [phoneHash, ipHash, BURST_MINUTES]
    );
    const waitAfter = (sends: number) => RESEND_WAITS[Math.min(sends, RESEND_WAITS.length) - 1];
    if (n.phoneHour > 0 && n.sinceLast < waitAfter(n.phoneHour)) {
      return { ok: false, reason: "too_soon", retryAfter: Math.ceil(waitAfter(n.phoneHour) - n.sinceLast) };
    }
    if (n.phoneHour >= PHONE_HOURLY_SENDS || n.phoneDay >= PHONE_DAILY_SENDS) return { ok: false, reason: "phone_limit" };
    if (n.ip >= IP_DAILY_SENDS || n.site >= SITE_DAILY_SENDS) {
      console.warn("[phone] send limit reached:", { ip: n.ip, site: n.site });
      return { ok: false, reason: "site_limit" };
    }
    if (n.ipBurst >= IP_BURST_SENDS || n.siteBurst >= SITE_BURST_SENDS) {
      console.warn("[phone] burst limit reached:", { ip: n.ipBurst, site: n.siteBurst });
      return { ok: false, reason: "burst_limit" };
    }
    const [row] = await manager.query(
      `INSERT INTO phone_code_events (kind, phone_hash, ip_hash) VALUES ('send', $1, $2) RETURNING id`,
      [phoneHash, ipHash]
    );
    return { ok: true, id: Number(row.id), retryAfter: waitAfter(n.phoneHour + 1) };
  });
}

export async function releaseSend(id: number): Promise<void> {
  await AppDataSource.query(`DELETE FROM phone_code_events WHERE id = $1`, [id]);
}

/** Counts one guess of a code or password. False when this number or username has used up its guesses for now. */
export function reserveCheck(phoneHash: string, ipHash: string, limitIp = false): Promise<boolean> {
  return withLock(async (manager) => {
    await manager.query(`DELETE FROM phone_code_events WHERE created_at < NOW() - INTERVAL '1 day'`);
    const [n] = await manager.query(
      `SELECT COUNT(*) FILTER (WHERE phone_hash = $1)::int AS "count",
              COUNT(*) FILTER (WHERE ip_hash = $3)::int AS "ip"
       FROM phone_code_events
       WHERE kind = 'check' AND created_at > NOW() - make_interval(mins => $2::int)`,
      [phoneHash, CHECK_WINDOW_MINUTES, ipHash]
    );
    if (n.count >= MAX_CHECKS || (limitIp && n.ip >= IP_PASSWORD_CHECKS)) return false;
    await manager.query(`INSERT INTO phone_code_events (kind, phone_hash, ip_hash) VALUES ('check', $1, $2)`, [
      phoneHash,
      ipHash,
    ]);
    return true;
  });
}

export async function clearChecks(phoneHash: string): Promise<void> {
  await AppDataSource.query(`DELETE FROM phone_code_events WHERE kind = 'check' AND phone_hash = $1`, [phoneHash]);
}
