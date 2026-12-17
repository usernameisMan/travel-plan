import type { PassType } from "@/lib/access";

export interface CreditPack {
  id: string;
  credits: number;
  priceCny: number;
  priceUsd: number;
  /** The recommended pack, shown highlighted */
  featured?: boolean;
}

export interface CreditStore {
  creemEnabled: boolean;
  /** Names of backend environment variables that still have to be set before purchases open */
  missingConfig?: string[];
  /** Credits used by one code of each type */
  codeCosts: Record<PassType, number>;
  packs: CreditPack[];
}

export interface CreditTransaction {
  id: number;
  passType: string;
  delta: number;
  txType: string;
  createdAt: string;
}

const PACK_NAMES: Record<string, [string, string]> = {
  credits_5: ["轻量包", "Lite"],
  credits_20: ["创作者包", "Creator"],
  credits_60: ["进阶包", "Pro"],
  credits_150: ["工作室包", "Studio"],
};

/**
 * Name and tag of a pack. The tag states the price per credit in the visitor's currency
 * (CNY and USD prices are set separately): a fact to compare, not a popularity claim.
 */
export function getPackCopy(pack: CreditPack, isZh: boolean) {
  const names = PACK_NAMES[pack.id];
  if (!names) return null;
  const unit = (isZh ? pack.priceCny : pack.priceUsd) / pack.credits;
  const tag = isZh ? `每积分约 ¥${unit.toFixed(1)}` : `About $${unit.toFixed(2)} per credit`;
  return { name: names[isZh ? 0 : 1], tag };
}

/** Each language shows its own currency only. */
export function formatPrice(price: { cny: number; usd: number }, isZh: boolean): string {
  if (!isZh) return `$${price.usd.toFixed(2)}`;
  return `¥${Number.isInteger(price.cny) ? price.cny : price.cny.toFixed(2)}`;
}
