import { AppDataSource } from "./data-source";
import { ensureCreatorTables } from "./creator-tables";

/**
 * AI chat billing.
 *
 * - Every user gets AI_FREE_ROUNDS_PER_DAY free rounds per day (China time). Unused rounds do not carry over.
 * - After that a round is paid from the user's AI points. Points are bought with credits:
 *   1 credit = AI_POINTS_PER_CREDIT points.
 * - A paid round costs what the model provider charges for its tokens plus a markup, converted to points.
 *   Users only ever see points; token prices, the provider and the markup stay on the server.
 * - A round that fails before anything reaches the user is free: a free round is given back and no points are taken.
 */

export const AI_FREE_ROUNDS_PER_DAY = 3;
export const AI_POINTS_PER_CREDIT = 1000;
/** A paid round needs at least this many points to start, so one round cannot run far past the balance */
export const AI_MIN_POINTS_TO_START = 10;
/** Most credits one exchange can convert */
export const AI_MAX_EXCHANGE_CREDITS = 100;

const num = (raw: string | undefined, fallback: number) => {
  const value = parseFloat(raw || "");
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

// Provider list prices in CNY per 1M tokens (peak hours), as published in December 2026.
// Off-peak hours cost half. Override with env vars when the provider changes its prices.
const PRICE_CACHE_HIT = num(process.env.AI_PRICE_CACHE_HIT_PER_M, 0.04);
const PRICE_CACHE_MISS = num(process.env.AI_PRICE_INPUT_PER_M, 2);
const PRICE_OUTPUT = num(process.env.AI_PRICE_OUTPUT_PER_M, 8);
const MARKUP = num(process.env.AI_BILLING_MARKUP, 0.15);
/** What one credit sells for, in CNY */
const CNY_PER_CREDIT = num(process.env.AI_CNY_PER_CREDIT, 5) || 5;

/**
 * Peak: 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday. Public holidays are off-peak at the provider
 * but cannot be detected here, so they are billed at the peak price.
 */
export function isPeakHour(at: Date = new Date()): boolean {
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours();
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

export class UsageMeter {
  inputTokens = 0;
  cachedTokens = 0;
  outputTokens = 0;

  /** Adds the token usage of one model reply or stream chunk */
  add(message: any): void {
    const usage = message?.usage_metadata;
    if (!usage) return;
    const input = Number(usage.input_tokens) || 0;
    const output = Number(usage.output_tokens) || 0;
    const raw = message?.response_metadata?.usage;
    const cached =
      Number(usage.input_token_details?.cache_read) ||
      Number(raw?.prompt_cache_hit_tokens) ||
      Number(raw?.prompt_tokens_details?.cached_tokens) ||
      0;
    this.inputTokens += input;
    this.outputTokens += output;
    this.cachedTokens += Math.min(cached, input);
  }

  get isEmpty(): boolean {
    return this.inputTokens === 0 && this.outputTokens === 0;
  }

  /** Provider cost in millionths of a yuan: tokens × (CNY per 1M tokens) */
  costMicroCny(at: Date = new Date()): number {
    const factor = isPeakHour(at) ? 1 : 0.5;
    const miss = this.inputTokens - this.cachedTokens;
    return Math.round(
      (miss * PRICE_CACHE_MISS + this.cachedTokens * PRICE_CACHE_HIT + this.outputTokens * PRICE_OUTPUT) * factor
    );
  }
}

/** Points a paid round costs: provider cost plus markup, in points, rounded up, at least 1 */
export function pointsForCost(costMicroCny: number): number {
  if (costMicroCny <= 0) return 0;
  const microCnyPerPoint = (CNY_PER_CREDIT * 1_000_000) / AI_POINTS_PER_CREDIT;
  return Math.max(1, Math.ceil((costMicroCny * (1 + MARKUP)) / microCnyPerPoint));
}

export interface AiRound {
  mode: "free" | "paid";
  /** The China-time date the free round was counted on, so a refund after midnight hits the right day */
  day: string | null;
}

export interface AiQuota {
  freeDaily: number;
  freeLeft: number;
  points: number;
  pointsPerCredit: number;
  minPointsToStart: number;
}

const TODAY_SQL = `(NOW() AT TIME ZONE 'Asia/Shanghai')::date`;

export async function getAiQuota(userId: string): Promise<AiQuota> {
  await ensureCreatorTables();
  const [[usage], [wallet]] = await Promise.all([
    AppDataSource.query(`SELECT free_used AS "freeUsed" FROM ai_daily_usage WHERE user_id = $1 AND day = ${TODAY_SQL}`, [
      userId,
    ]),
    AppDataSource.query(`SELECT points FROM ai_wallets WHERE user_id = $1`, [userId]),
  ]);
  return {
    freeDaily: AI_FREE_ROUNDS_PER_DAY,
    freeLeft: Math.max(0, AI_FREE_ROUNDS_PER_DAY - Number(usage?.freeUsed || 0)),
    points: Number(wallet?.points || 0),
    pointsPerCredit: AI_POINTS_PER_CREDIT,
    minPointsToStart: AI_MIN_POINTS_TO_START,
  };
}

/** Takes a free round if one is left today, else checks the points. Null when the user cannot chat. */
export async function startAiRound(userId: string): Promise<AiRound | null> {
  await ensureCreatorTables();
  // One statement, so two chats sent at once cannot both take the last free round
  const [free] = await AppDataSource.query(
    `INSERT INTO ai_daily_usage AS u (user_id, day, free_used)
     VALUES ($1, ${TODAY_SQL}, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET free_used = u.free_used + 1
     WHERE u.free_used < $2
     RETURNING TO_CHAR(day, 'YYYY-MM-DD') AS day`,
    [userId, AI_FREE_ROUNDS_PER_DAY]
  );
  if (free) return { mode: "free", day: free.day };

  const [wallet] = await AppDataSource.query(`SELECT points FROM ai_wallets WHERE user_id = $1`, [userId]);
  return Number(wallet?.points || 0) >= AI_MIN_POINTS_TO_START ? { mode: "paid", day: null } : null;
}

export interface AiRoundResult {
  mode: "free" | "paid";
  /** Points taken for this round */
  pointsUsed: number;
  freeLeft: number;
  points: number;
}

/**
 * Settles a round. `delivered` is whether any reply or route reached the user; without it the round is free.
 * Never throws: billing problems are logged and must not break the chat.
 */
export async function finishAiRound(
  userId: string,
  round: AiRound,
  meter: UsageMeter,
  delivered: boolean,
  outcome: string
): Promise<AiRoundResult | null> {
  try {
    const costMicroCny = meter.costMicroCny();
    let pointsUsed = 0;

    if (round.mode === "free" && !delivered && round.day) {
      await AppDataSource.query(
        `UPDATE ai_daily_usage SET free_used = GREATEST(free_used - 1, 0) WHERE user_id = $1 AND day = $2::date`,
        [userId, round.day]
      );
    }
    if (round.mode === "paid" && delivered) {
      const due = pointsForCost(costMicroCny);
      if (due > 0) {
        // A round can cost more than what is left; the balance then stops at zero
        pointsUsed = await AppDataSource.transaction(async (manager) => {
          const [wallet] = await manager.query(`SELECT points FROM ai_wallets WHERE user_id = $1 FOR UPDATE`, [
            userId,
          ]);
          const taken = Math.min(due, Number(wallet?.points || 0));
          if (taken > 0) {
            await manager.query(
              `UPDATE ai_wallets SET points = points - $2, updated_at = NOW() WHERE user_id = $1`,
              [userId, taken]
            );
          }
          return taken;
        });
      }
    }

    await AppDataSource.query(
      `INSERT INTO ai_usage_logs (user_id, mode, input_tokens, cached_tokens, output_tokens, cost_micro_cny, points, outcome)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        userId,
        round.mode,
        meter.inputTokens,
        meter.cachedTokens,
        meter.outputTokens,
        costMicroCny,
        pointsUsed,
        delivered ? outcome : `${outcome}:refunded`,
      ]
    );

    const quota = await getAiQuota(userId);
    return { mode: round.mode, pointsUsed, freeLeft: quota.freeLeft, points: quota.points };
  } catch (err) {
    console.error("[AI billing] could not settle round:", err);
    return null;
  }
}

export class ExchangeError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Converts credits into AI points in one transaction. The credit account must already exist. */
export async function exchangeCreditsForPoints(userId: string, credits: number) {
  if (!Number.isInteger(credits) || credits < 1 || credits > AI_MAX_EXCHANGE_CREDITS) {
    throw new ExchangeError(400, "INVALID_AMOUNT", `每次可兑换 1–${AI_MAX_EXCHANGE_CREDITS} 积分`);
  }
  await ensureCreatorTables();
  const points = credits * AI_POINTS_PER_CREDIT;

  return AppDataSource.transaction(async (manager) => {
    const [account] = await manager.query(
      `SELECT day_credits AS "balance" FROM user_code_credits WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    const balance = Number(account?.balance || 0);
    if (balance < credits) {
      throw new ExchangeError(402, "INSUFFICIENT_CREDITS", `积分不足（需要 ${credits}，剩余 ${balance}）`);
    }
    await manager.query(
      `UPDATE user_code_credits SET day_credits = day_credits - $1, updated_at = NOW() WHERE user_id = $2`,
      [credits, userId]
    );
    const [wallet] = await manager.query(
      `INSERT INTO ai_wallets AS w (user_id, points, total_points_added)
       VALUES ($1, $2, $2)
       ON CONFLICT (user_id) DO UPDATE SET
         points = w.points + EXCLUDED.points,
         total_points_added = w.total_points_added + EXCLUDED.points,
         updated_at = NOW()
       RETURNING points`,
      [userId, points]
    );
    await manager.query(
      `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, note)
       VALUES ($1, 'credit', $2, 'ai_exchange', $3)`,
      [userId, -credits, `${points} AI points`]
    );
    return { credits: balance - credits, points: Number(wallet.points), pointsAdded: points };
  });
}
