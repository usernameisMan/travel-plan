import { AppDataSource } from "./data-source";
import { countUserRows, joinRouteDuplicates, lockAccountMerges, moveUserRows } from "./account-merge";

// Ties a WeChat user of the mini program to an account that has its own sign-in (phone, password, Auth0),
// so both apps open the same data. The caller has proved both sides: the account by being signed in to
// it, the WeChat user by a fresh wx.login code.

/** user_identities.provider of mini program sign-ins; provider_user_id is the openid, never returned */
export const WECHAT_PROVIDER = "wechat_mp";
/** Prefix of the user_id given to accounts first made in the mini program; never contains the openid */
export const WECHAT_USER_PREFIX = "wxmp";

/**
 * linked: this WeChat user is on the account now (or was already);
 * merged: the account it had in the mini program moved into this one;
 * switched: it was on another full account, which keeps its data and its other sign-ins
 */
export type BindOutcome = "linked" | "merged" | "switched";

/** Returns null when the account does not exist (any more) */
export function bindWechat(
  userId: string,
  wechat: { openid: string; unionid: string | null }
): Promise<{ identityId: number; outcome: BindOutcome } | null> {
  return AppDataSource.transaction(async (manager) => {
    await lockAccountMerges(manager);
    const [account] = await manager.query(`SELECT uid::int AS "uid" FROM user_accounts WHERE user_id = $1 FOR UPDATE`, [userId]);
    if (!account?.uid) return null;

    // Known already: only the time changes here, and the row keeps the account it is on
    const [identity] = await manager.query(
      `INSERT INTO user_identities (uid, provider, provider_user_id, connection, profile, last_login_at, synced_at)
       VALUES ($1, $2, $3, $2, $4, NOW(), NOW())
       ON CONFLICT (provider, provider_user_id) DO UPDATE SET last_login_at = NOW()
       RETURNING id, uid::int AS "uid"`,
      [account.uid, WECHAT_PROVIDER, wechat.openid, wechat.unionid ? JSON.stringify({ unionid: wechat.unionid }) : null]
    );
    const identityId = Number(identity.id);
    if (identity.uid === account.uid) return { identityId, outcome: "linked" as const };

    const [previous] = await manager.query(
      `SELECT a.user_id AS "userId",
              EXISTS (SELECT 1 FROM user_identities i WHERE i.uid = a.uid AND i.id <> $2) AS "hasOtherSignIn"
       FROM user_accounts a WHERE a.uid = $1 FOR UPDATE`,
      [identity.uid, identityId]
    );
    // Only this WeChat user could ever open that account, so its data comes along instead of being stranded
    const mergeable = previous && !previous.hasOtherSignIn && previous.userId.startsWith(`${WECHAT_USER_PREFIX}|`);
    if (mergeable) {
      const counts = await countUserRows(manager, previous.userId);
      await joinRouteDuplicates(manager, previous.userId, userId);
      await moveUserRows(manager, previous.userId, userId, { keep: "to", actor: "wechat-bind" });
      // The old user ID is gone afterwards; this is the only trace of where its rows went
      await manager.query(
        `INSERT INTO admin_audit_log (admin_id, admin_email, action, target_type, target_id, detail)
         VALUES (0, 'wechat-bind', 'account_bind', 'user', $1, $2)`,
        [
          userId,
          JSON.stringify({
            from: previous.userId,
            to: userId,
            droppedUid: identity.uid,
            rows: Object.fromEntries(counts.filter((c) => c.rows > 0).map((c) => [`${c.table}.${c.column}`, c.rows])),
          }),
        ]
      );
    }
    await manager.query(`UPDATE user_identities SET uid = $1 WHERE id = $2`, [account.uid, identityId]);
    return { identityId, outcome: mergeable ? ("merged" as const) : previous ? ("switched" as const) : ("linked" as const) };
  });
}

/**
 * Takes WeChat users off an account: only `identityId`, or all of them. The data stays with the account;
 * the next mini program sign-in of that WeChat user starts a new, empty one.
 * Returns false when WeChat is the only way into the account, because its data could never be opened again.
 */
export function unbindWechat(userId: string, identityId: number | null): Promise<boolean> {
  return AppDataSource.transaction(async (manager) => {
    await lockAccountMerges(manager);
    const [account] = await manager.query(
      `SELECT a.uid::int AS "uid",
              EXISTS (SELECT 1 FROM user_identities i WHERE i.uid = a.uid AND i.provider IN ('phone', 'auth0')) AS "hasOtherSignIn"
       FROM user_accounts a WHERE a.user_id = $1 FOR UPDATE`,
      [userId]
    );
    if (!account?.hasOtherSignIn) return false;
    const params = [account.uid, WECHAT_PROVIDER, identityId];
    const which = `uid = $1 AND provider = $2 AND ($3::int IS NULL OR id = $3::int)`;
    await manager.query(
      `DELETE FROM login_sessions WHERE identity_id IN (SELECT id FROM user_identities WHERE ${which})`,
      params
    );
    await manager.query(`DELETE FROM user_identities WHERE ${which}`, params);
    return true;
  });
}
