import type { EntityManager } from "typeorm";

// Business tables key on user_id (an Auth0 sub, "phone|…" or "wxmp|…"), so joining two accounts means
// rewriting it everywhere. Used by the admin console's account migration (api/admin.ts) and when a WeChat
// user binds an existing account (lib/account-binding.ts).
// A new table or column that holds a user ID must be added to one of the two lists below, and
// scripts/account-migration.sql must follow every change here.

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

/** How many rows of each table reference this Auth0 ID. Table and column names are constants above. */
export async function countUserRows(manager: EntityManager, userId: string) {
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

/** One merge at a time; scripts/account-migration.sql takes the same lock */
export async function lockAccountMerges(manager: EntityManager): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext('admin_account_migration'))`);
}

export interface MoveOptions {
  /** Whose username, user ID, creator profile and referral stay when both accounts have one */
  keep: "from" | "to";
  /** Who did it, noted on feedback this closes */
  actor: string;
}

/** Moves everything `from` owns to `to`. Call it inside a transaction, after lockAccountMerges. */
export async function moveUserRows(manager: EntityManager, from: string, to: string, options: MoveOptions): Promise<void> {
  for (const { table, column } of PLAIN_USER_COLUMNS) {
    await manager.query(`UPDATE ${table} SET ${column} = $2 WHERE ${column} = $1`, [from, to]);
  }
  await mergeUserRows(manager, from, to, options);
}

/** Moves the rows that sit under a unique key, merging them with what the other account already has */
async function mergeUserRows(manager: EntityManager, from: string, to: string, { keep, actor }: MoveOptions) {
  const [kept, dropped] = keep === "from" ? [from, to] : [to, from];

  // One username and user ID stays, under the user_id `to`; every sign-in of both accounts now points at it
  const [keptAccount] = await manager.query(`SELECT uid FROM user_accounts WHERE user_id = $1 FOR UPDATE`, [kept]);
  if (keptAccount?.uid != null) {
    await manager.query(
      `UPDATE user_identities SET uid = $1
       WHERE (provider = 'auth0' AND provider_user_id = $2)
          OR uid = (SELECT uid FROM user_accounts WHERE user_id = $2)`,
      [keptAccount.uid, dropped]
    );
    await manager.query(`DELETE FROM user_accounts WHERE user_id = $1`, [dropped]);
    await manager.query(`UPDATE user_accounts SET user_id = $1, updated_at = NOW() WHERE user_id = $2`, [to, kept]);
  }

  // The kept account's creator profile wins when there is one
  await manager.query(
    `DELETE FROM creator_profiles WHERE user_id = $2 AND EXISTS (SELECT 1 FROM creator_profiles WHERE user_id = $1)`,
    [kept, dropped]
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

  // One unresolved feedback per user: if both have one, the one being moved is marked resolved first
  await manager.query(
    `UPDATE user_feedback SET status = 'resolved', resolved_at = COALESCE(resolved_at, NOW()), updated_by = $3
     WHERE user_id = $1 AND status <> 'resolved'
       AND EXISTS (SELECT 1 FROM user_feedback WHERE user_id = $2 AND status <> 'resolved')`,
    [from, to, actor]
  );
  await manager.query(`UPDATE user_feedback SET user_id = $2 WHERE user_id = $1`, [from, to]);

  // Who invited this account: the kept account's binding wins; an account that ends up inviting itself is dropped
  await manager.query(
    `DELETE FROM user_referrals WHERE invitee_user_id = $2 AND EXISTS (SELECT 1 FROM user_referrals WHERE invitee_user_id = $1)`,
    [kept, dropped]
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

/**
 * When both accounts have the same route as a favorite or unlocked, keeps one row, because the rest of
 * the code expects one per user and route. Time left on both passes adds up, as when a reader redeems a
 * second code. Call it before moveUserRows. The admin migration does not: its new account is empty.
 */
export async function joinRouteDuplicates(manager: EntityManager, from: string, to: string): Promise<void> {
  await manager.query(
    `DELETE FROM packet_favorites f USING packet_favorites t
     WHERE f.user_id = $1 AND t.user_id = $2 AND t.packet_id = f.packet_id`,
    [from, to]
  );

  const pairs: Array<{ fromId: number; toId: number; fromEnds: Date | null; toEnds: Date | null; fromOpen: boolean; toOpen: boolean }> =
    await manager.query(
      `SELECT DISTINCT ON (f.id)
              f.id AS "fromId", t.id AS "toId",
              f.access_expires_at AS "fromEnds", t.access_expires_at AS "toEnds",
              (f.revoked IS NOT TRUE AND (f.access_expires_at IS NULL OR f.access_expires_at > NOW())) AS "fromOpen",
              (t.revoked IS NOT TRUE AND (t.access_expires_at IS NULL OR t.access_expires_at > NOW())) AS "toOpen"
       FROM packet_purchase f
       JOIN packet_purchase t ON t.user_id = $2 AND t.item_id = f.item_id AND t.item_type = f.item_type
       WHERE f.user_id = $1
       ORDER BY f.id, t.id`,
      [from, to]
    );
  for (const pair of pairs) {
    if (pair.fromOpen) {
      // An empty end means the access never ends
      const forever = !pair.fromEnds || (pair.toOpen && !pair.toEnds);
      const base = pair.toOpen && pair.toEnds ? new Date(pair.toEnds).getTime() : Date.now();
      const ends = forever ? null : new Date(base + new Date(pair.fromEnds!).getTime() - Date.now());
      await manager.query(
        `UPDATE packet_purchase SET access_expires_at = $2, revoked = FALSE, acquired_at = NOW() WHERE id = $1`,
        [pair.toId, ends]
      );
    }
    await manager.query(`DELETE FROM packet_purchase WHERE id = $1`, [pair.fromId]);
  }
}
