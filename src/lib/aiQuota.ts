import { http } from "@/lib/http";

/** What the AI chat allowance looks like to the user. Token prices never reach the browser. */
export interface AiQuota {
  /** Free rounds every day; unused ones do not carry over */
  freeDaily: number;
  freeLeft: number;
  /** AI points, bought with credits */
  points: number;
  pointsPerCredit: number;
  /** A paid round needs at least this many points to start */
  minPointsToStart: number;
  /** The user's credit balance, for exchanging */
  credits: number;
  maxExchangeCredits: number;
}

/** Sent by the chat after each reply */
export interface AiRoundUsage {
  mode: "free" | "paid";
  pointsUsed: number;
  freeLeft: number;
  points: number;
}

export const AI_QUOTA_CHANGED_EVENT = "ai-quota-changed";

export async function fetchAiQuota(): Promise<AiQuota> {
  const res = await http.get<{ data: AiQuota }>("/api/ai/quota");
  return res.data;
}

export async function exchangeCreditsForAiPoints(credits: number) {
  const res = await http.post<{ data: { credits: number; points: number; pointsAdded: number } }>(
    "/api/ai/exchange",
    { credits }
  );
  // Lets an open chat panel and the credits page show the new balance
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AI_QUOTA_CHANGED_EVENT));
  return res.data;
}

export function canChat(quota: AiQuota | null): boolean {
  return !quota || quota.freeLeft > 0 || quota.points >= quota.minPointsToStart;
}
