import type { PassType } from "@/lib/access";

export interface CreditPack {
  id: string;
  credits: number;
  priceCny: number;
  priceUsd: number;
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

/** Each language shows its own currency only. */
export function formatPrice(price: { cny: number; usd: number }, isZh: boolean): string {
  if (!isZh) return `$${price.usd.toFixed(2)}`;
  return `¥${Number.isInteger(price.cny) ? price.cny : price.cny.toFixed(2)}`;
}
