import * as crypto from "crypto";
import { AppDataSource } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

const PUBLIC_ID_LENGTH = 20;

export interface CreatorRef {
  id: string;
  /** Empty when the creator has not chosen a name */
  name: string;
}

/** Stands in for the Auth0 user id, which must not appear in public responses. */
export function getCreatorPublicId(userId: string): string {
  return crypto.createHash("sha256").update(userId, "utf8").digest("hex").slice(0, PUBLIC_ID_LENGTH);
}

export async function findCreatorUserId(publicId: string): Promise<string | null> {
  if (!new RegExp(`^[0-9a-f]{${PUBLIC_ID_LENGTH}}$`).test(publicId)) return null;
  await ensureCreatorTables();
  const rows = await AppDataSource.query(
    `SELECT c.user_id AS "userId"
     FROM (
       SELECT user_id FROM packet WHERE user_id IS NOT NULL
       UNION
       SELECT user_id FROM creator_profiles
     ) c
     WHERE LEFT(ENCODE(SHA256(CONVERT_TO(c.user_id, 'UTF8')), 'hex'), ${PUBLIC_ID_LENGTH}) = $1
     LIMIT 1`,
    [publicId]
  );
  return rows[0]?.userId ?? null;
}

export async function loadCreatorRefs(userIds: Array<string | null | undefined>): Promise<Map<string, CreatorRef>> {
  const ids = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))));
  if (ids.length === 0) return new Map();
  await ensureCreatorTables();
  const rows: Array<{ userId: string; name: string | null }> = await AppDataSource.query(
    `SELECT user_id AS "userId", display_name AS "name" FROM creator_profiles WHERE user_id = ANY($1::text[])`,
    [ids]
  );
  const names = new Map(rows.map((row) => [row.userId, (row.name || "").trim()]));
  return new Map(ids.map((id) => [id, { id: getCreatorPublicId(id), name: names.get(id) || "" }]));
}

/** Creator user id → end of this reader's subscription. Ended subscriptions are included. */
export async function loadSubscriptions(userId?: string | null): Promise<Map<string, Date>> {
  if (!userId) return new Map();
  await ensureCreatorTables();
  const rows: Array<{ creatorId: string; expiresAt: string }> = await AppDataSource.query(
    `SELECT creator_id AS "creatorId", expires_at AS "expiresAt"
     FROM creator_subscriptions
     WHERE user_id = $1
     ORDER BY expires_at DESC`,
    [userId]
  );
  return new Map(rows.map((row) => [row.creatorId, new Date(row.expiresAt)]));
}
