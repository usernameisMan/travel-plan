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

const PACK_COPY: Record<string, { name: [string, string]; tag: [string, string] }> = {
  credits_5: { name: ["轻量包", "Lite"], tag: ["适合单次尝鲜", "Great for a first try"] },
  credits_20: { name: ["创作者包", "Creator"], tag: ["最受欢迎", "Most popular"] },
  credits_60: { name: ["进阶包", "Pro"], tag: ["高性价比", "Great value"] },
  credits_150: { name: ["工作室包", "Studio"], tag: ["批量特惠", "Bulk deal"] },
};

/**
 * Name and tag of a pack. Packs after the cheapest-per-credit baseline add their saving,
 * worked out in the currency the visitor sees (CNY and USD prices are set separately).
 */
export function getPackCopy(pack: CreditPack, packs: CreditPack[], isZh: boolean) {
  const copy = PACK_COPY[pack.id];
  if (!copy) return null;
  const i = isZh ? 0 : 1;
  const unitPrice = (p: CreditPack) => (isZh ? p.priceCny : p.priceUsd) / p.credits;
  const baseline = Math.max(...packs.map(unitPrice));
  const saving = Math.round((1 - unitPrice(pack) / baseline) * 100);
  const tag = saving > 0 ? `${copy.tag[i]} · ${isZh ? "省" : "Save"} ${saving}%` : copy.tag[i];
  return { name: copy.name[i], tag };
}

/** Each language shows its own currency only. */
export function formatPrice(price: { cny: number; usd: number }, isZh: boolean): string {
  if (!isZh) return `$${price.usd.toFixed(2)}`;
  return `¥${Number.isInteger(price.cny) ? price.cny : price.cny.toFixed(2)}`;
}
