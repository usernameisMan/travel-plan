import type { Request } from "express";
import { AppDataSource } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";
import { ensureUserAccount, fetchAuthProfile } from "./user-accounts";
import { ensureUserCreditAccount } from "../api/creator";

/** Credits the inviter gets once an invitee finishes and shares their first route */
export const REFERRAL_REWARD_CREDITS = 2;
/** Rewarded invites per inviter per calendar month (Beijing time); later ones are recorded but pay nothing */
export const REFERRAL_MONTHLY_CAP = 10;
/** An invite link only binds an account created this recently, so existing users cannot be claimed */
export const REFERRAL_BIND_WINDOW_MS = 24 * 60 * 60 * 1000;
/** A qualifying route has a day with at least this many stops */
export const REFERRAL_MIN_STOPS_PER_DAY = 2;

export class ReferralError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** What GET /api/referrals/me returns; keep in step with MyReferrals in apps/web/src/lib/referral.ts */
export interface MyReferrals {
  /** Our own numeric user ID, put in the invite link */
  uid: number | null;
  invitedCount: number;
  rewardedCount: number;
  earnedCredits: number;
  rewardCredits: number;
  monthlyCap: number;
  minStopsPerDay: number;
  /** The account was created within the bind window: the client shows the one-time invite card */
  newAccount: boolean;
  /** Someone invited this account */
  invited: boolean;
}

function isNewAccount(createdAt: unknown): boolean {
  if (!createdAt) return false;
  const time = new Date(createdAt as string).getTime();
  return Number.isFinite(time) && Date.now() - time < REFERRAL_BIND_WINDOW_MS;
}

export async function getMyReferrals(user: Request["user"]): Promise<MyReferrals | null> {
  const account = await ensureUserAccount(user);
  if (!account) return null;
  const [row] = await AppDataSource.query(
    `SELECT a.created_at AS "createdAt",
            (SELECT COUNT(*)::int FROM user_referrals WHERE inviter_user_id = a.user_id) AS "invitedCount",
            (SELECT COUNT(*)::int FROM user_referrals
              WHERE inviter_user_id = a.user_id AND rewarded_at IS NOT NULL AND reward_credits > 0) AS "rewardedCount",
            (SELECT COALESCE(SUM(reward_credits), 0)::int FROM user_referrals
              WHERE inviter_user_id = a.user_id) AS "earnedCredits",
            EXISTS (SELECT 1 FROM user_referrals WHERE invitee_user_id = a.user_id) AS "invited"
     FROM user_accounts a WHERE a.user_id = $1`,
    [account.userId]
  );
  return {
    uid: account.uid ?? null,
    invitedCount: Number(row?.invitedCount || 0),
    rewardedCount: Number(row?.rewardedCount || 0),
    earnedCredits: Number(row?.earnedCredits || 0),
    rewardCredits: REFERRAL_REWARD_CREDITS,
    monthlyCap: REFERRAL_MONTHLY_CAP,
    minStopsPerDay: REFERRAL_MIN_STOPS_PER_DAY,
    newAccount: isNewAccount(row?.createdAt),
    invited: Boolean(row?.invited),
  };
}

/**
 * Binds the signed-in user to the inviter from the invite link. Only a brand-new account can be bound,
 * only once, and never to itself. Returns whether this call made the binding.
 */
export async function claimReferral(req: Request, rawInviterUid: unknown): Promise<{ bound: boolean }> {
  const inviterUid = Number(rawInviterUid);
  if (!Number.isSafeInteger(inviterUid) || inviterUid <= 0) {
    throw new ReferralError(400, "INVALID_INVITE", "邀请链接无效");
  }
  const account = await ensureUserAccount(req.user);
  if (!account) throw new ReferralError(401, "UNAUTHENTICATED", "请先登录");
  await ensureCreatorTables();

  const [existing] = await AppDataSource.query(`SELECT 1 FROM user_referrals WHERE invitee_user_id = $1`, [
    account.userId,
  ]);
  if (existing) return { bound: false };

  const [me] = await AppDataSource.query(`SELECT created_at AS "createdAt" FROM user_accounts WHERE user_id = $1`, [
    account.userId,
  ]);
  if (!isNewAccount(me?.createdAt)) {
    throw new ReferralError(409, "NOT_NEW_ACCOUNT", "邀请只对新注册的账号有效");
  }
  const [inviter] = await AppDataSource.query(`SELECT user_id AS "userId" FROM user_accounts WHERE uid = $1`, [
    inviterUid,
  ]);
  if (!inviter) throw new ReferralError(404, "INVITER_NOT_FOUND", "邀请人不存在");
  if (inviter.userId === account.userId) throw new ReferralError(400, "SELF_INVITE", "不能邀请自己");

  const rows = await AppDataSource.query(
    `INSERT INTO user_referrals (invitee_user_id, inviter_user_id) VALUES ($1, $2)
     ON CONFLICT (invitee_user_id) DO NOTHING
     RETURNING invitee_user_id`,
    [account.userId, inviter.userId]
  );
  const bound = rows.length > 0;
  if (bound) await rewardReferralIfQualified(req);
  return { bound };
}

/** The invitee has their own (not copied) shared route with a day of enough stops */
async function hasQualifyingRoute(userId: string): Promise<boolean> {
  const [row] = await AppDataSource.query(
    `SELECT EXISTS (
       SELECT 1 FROM packet p
       WHERE p.user_id = $1
         AND (p.share_type = 'code_gated' OR p.is_public = TRUE)
         AND p.admin_disabled_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM guide_clone_logs l WHERE l.cloned_packet_id = p.id)
         AND EXISTS (
           SELECT 1 FROM marker m
           JOIN itinerary_day d ON d.id = m.day_id AND d.packet_id = p.id::text
           WHERE m.packet_id = p.id::text
           GROUP BY m.day_id
           HAVING COUNT(*) >= $2
         )
     ) AS "ok"`,
    [userId, REFERRAL_MIN_STOPS_PER_DAY]
  );
  return Boolean(row?.ok);
}

/**
 * The invitee signed in with a texted code, or Auth0 says their email is verified (asked again when the
 * mirror does not say so yet).
 */
async function hasVerifiedContact(req: Request, userId: string): Promise<boolean> {
  const [phone] = await AppDataSource.query(
    `SELECT 1 FROM user_identities i JOIN user_accounts a ON a.uid = i.uid
     WHERE a.user_id = $1 AND i.provider = 'phone'`,
    [userId]
  );
  if (phone) return true;
  const [row] = await AppDataSource.query(
    `SELECT email_verified AS "verified" FROM user_identities WHERE provider = 'auth0' AND provider_user_id = $1`,
    [userId]
  );
  if (row?.verified === true) return true;
  const profile = await fetchAuthProfile(req);
  if (profile?.email_verified !== true) return false;
  await AppDataSource.query(
    `UPDATE user_identities SET email_verified = TRUE WHERE provider = 'auth0' AND provider_user_id = $1`,
    [userId]
  );
  return true;
}

/**
 * Pays the inviter once the signed-in invitee qualifies. Cheap when there is nothing to do (one indexed
 * lookup). Never throws: a failure here must not fail the save that triggered it.
 */
export async function rewardReferralIfQualified(req: Request): Promise<void> {
  const inviteeId = req.user?.sub;
  if (!inviteeId) return;
  try {
    await ensureCreatorTables();
    const [pending] = await AppDataSource.query(
      `SELECT inviter_user_id AS "inviterId" FROM user_referrals
       WHERE invitee_user_id = $1 AND rewarded_at IS NULL`,
      [inviteeId]
    );
    if (!pending) return;
    if (!(await hasQualifyingRoute(inviteeId))) return;
    if (!(await hasVerifiedContact(req, inviteeId))) {
      await AppDataSource.query(
        `UPDATE user_referrals SET pending_reason = 'email_unverified' WHERE invitee_user_id = $1 AND rewarded_at IS NULL`,
        [inviteeId]
      );
      return;
    }

    // Outside the transaction: a first-time inviter gets the starting balance before the reward is added
    await ensureUserCreditAccount(pending.inviterId);
    await AppDataSource.transaction(async (manager) => {
      // One reward at a time per inviter, so concurrent invitees cannot slip past the monthly cap
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext('referral:' || $1))`, [pending.inviterId]);
      const [locked] = await manager.query(
        `SELECT inviter_user_id AS "inviterId" FROM user_referrals
         WHERE invitee_user_id = $1 AND rewarded_at IS NULL FOR UPDATE`,
        [inviteeId]
      );
      if (!locked) return;
      const [month] = await manager.query(
        `SELECT COUNT(*)::int AS "count" FROM user_referrals
         WHERE inviter_user_id = $1 AND reward_credits > 0
           AND rewarded_at >= (date_trunc('month', NOW() AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'Asia/Shanghai')`,
        [locked.inviterId]
      );
      const credits = Number(month?.count || 0) >= REFERRAL_MONTHLY_CAP ? 0 : REFERRAL_REWARD_CREDITS;
      await manager.query(
        `UPDATE user_referrals SET rewarded_at = NOW(), reward_credits = $2,
                pending_reason = CASE WHEN $2 = 0 THEN 'monthly_cap' END
         WHERE invitee_user_id = $1`,
        [inviteeId, credits]
      );
      if (credits === 0) return;
      await manager.query(
        `UPDATE user_code_credits SET day_credits = day_credits + $2, updated_at = NOW() WHERE user_id = $1`,
        [locked.inviterId, credits]
      );
      const [invitee] = await manager.query(`SELECT uid::int AS "uid" FROM user_accounts WHERE user_id = $1`, [
        inviteeId,
      ]);
      await manager.query(
        `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, note)
         VALUES ($1, 'credit', $2, 'referral_reward', $3)`,
        [locked.inviterId, credits, invitee?.uid ? `invitee uid ${invitee.uid}` : null]
      );
    });
  } catch (err) {
    console.error("[referrals] could not check or pay the referral reward:", err);
  }
}
