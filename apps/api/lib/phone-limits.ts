import * as crypto from "crypto";
import type { EntityManager } from "typeorm";
import type { Request } from "express";
import { AppDataSource } from "./data-source";
import { RESEND_SECONDS } from "./aliyun-sms";

// Every text message costs money and anyone can ask for one, so sends and guesses are counted in
// phone_code_events. Rows hold keyed hashes of the number and the IP, and are deleted after a day.

const PHONE_HOURLY_SENDS = 5;
const PHONE_DAILY_SENDS = 10;
const IP_DAILY_SENDS = 60;
/** The whole site's cap for 24 hours, so an attack from many numbers cannot run up the bill */
const SITE_DAILY_SENDS = 300;
const MAX_CHECKS = 5;
const CHECK_WINDOW_MINUTES = 10;

const MIN_SECRET_LENGTH = 32;

function getPhoneSecret(): string | null {
  const secret = process.env.PHONE_HASH_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export const hasPhoneSecret = () => getPhoneSecret() !== null;

function keyedHash(kind: "phone" | "ip", value: string): string {
  const secret = getPhoneSecret();
  if (!secret) throw new Error("PHONE_HASH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex");
}

/** The only form in which a phone number is stored. Changing PHONE_HASH_SECRET orphans every phone account. */
export const hashPhone = (phone: string) => keyedHash("phone", phone);

/** Vercel sets these headers itself, so a client cannot fake them */
export function hashClientIp(req: Request): string {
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
  | { ok: true; id: number }
  | { ok: false; reason: "too_soon"; retryAfter: number }
  | { ok: false; reason: "phone_limit" | "site_limit" };

/** Counts a send before it happens. Give the slot back with releaseSend when no message went out. */
export function reserveSend(phoneHash: string, ipHash: string): Promise<SendSlot> {
  return withLock<SendSlot>(async (manager) => {
    await manager.query(`DELETE FROM phone_code_events WHERE created_at < NOW() - INTERVAL '1 day'`);
    const [n] = await manager.query(
      `SELECT COUNT(*)::int AS "site",
              COUNT(*) FILTER (WHERE ip_hash = $2)::int AS "ip",
              COUNT(*) FILTER (WHERE phone_hash = $1)::int AS "phoneDay",
              COUNT(*) FILTER (WHERE phone_hash = $1 AND created_at > NOW() - INTERVAL '1 hour')::int AS "phoneHour",
              EXTRACT(EPOCH FROM NOW() - MAX(created_at) FILTER (WHERE phone_hash = $1))::float AS "sinceLast"
       FROM phone_code_events WHERE kind = 'send'`,
      [phoneHash, ipHash]
    );
    if (n.sinceLast !== null && n.sinceLast < RESEND_SECONDS) {
      return { ok: false, reason: "too_soon", retryAfter: Math.ceil(RESEND_SECONDS - n.sinceLast) };
    }
    if (n.phoneHour >= PHONE_HOURLY_SENDS || n.phoneDay >= PHONE_DAILY_SENDS) return { ok: false, reason: "phone_limit" };
    if (n.ip >= IP_DAILY_SENDS || n.site >= SITE_DAILY_SENDS) {
      console.warn("[phone] send limit reached:", { ip: n.ip, site: n.site });
      return { ok: false, reason: "site_limit" };
    }
    const [row] = await manager.query(
      `INSERT INTO phone_code_events (kind, phone_hash, ip_hash) VALUES ('send', $1, $2) RETURNING id`,
      [phoneHash, ipHash]
    );
    return { ok: true, id: Number(row.id) };
  });
}

export async function releaseSend(id: number): Promise<void> {
  await AppDataSource.query(`DELETE FROM phone_code_events WHERE id = $1`, [id]);
}

/** Counts one guess of a code. False when this number has used up its guesses for now. */
export function reserveCheck(phoneHash: string, ipHash: string): Promise<boolean> {
  return withLock(async (manager) => {
    const [n] = await manager.query(
      `SELECT COUNT(*)::int AS "count" FROM phone_code_events
       WHERE kind = 'check' AND phone_hash = $1 AND created_at > NOW() - make_interval(mins => $2::int)`,
      [phoneHash, CHECK_WINDOW_MINUTES]
    );
    if (n.count >= MAX_CHECKS) return false;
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
