import type { PassType } from "@/lib/access";
import { http, HttpError } from "@/lib/http";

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
  /** Chinese pages pay with Alipay (CNY) when this is on; older backends do not send it */
  alipayEnabled?: boolean;
  alipayMissingConfig?: string[];
  /** Credits used by one code of each type, retired types included */
  codeCosts: Record<PassType, number>;
  /** The types that can still be created; older backends do not send it */
  mintablePassTypes?: PassType[];
  packs: CreditPack[];
  /** Most packs one order may contain; older backends do not send it and sell one at a time */
  maxPacksPerOrder?: number;
  /** Temporary ¥0.01 test purchase (travel-plan#242); older backends do not send it */
  testPack?: TestPack | null;
}

export type TestPack = Pick<CreditPack, "id" | "credits" | "priceCny">;

export interface CreditTransaction {
  id: number;
  passType: string;
  delta: number;
  txType: string;
  createdAt: string;
}

const PACK_NAMES: Record<string, [string, string]> = {
  pack_5: ["体验包", "Starter"],
  pack_10: ["常用包", "Regular"],
  pack_20: ["专业包", "Pro"],
  pack_50: ["大额包", "Bulk"],
};

/**
 * Name and tag of a pack. The tag states the price of one use (1 credit = one 7-day pass) in the
 * visitor's currency (CNY and USD prices are set separately): a fact to compare, not a popularity claim.
 */
export function getPackCopy(pack: CreditPack, isZh: boolean) {
  const names = PACK_NAMES[pack.id];
  if (!names) return null;
  const unit = (isZh ? pack.priceCny : pack.priceUsd) / pack.credits;
  const tag = isZh ? `¥${unit.toFixed(2)} / 次` : `$${unit.toFixed(2)} per use`;
  return { name: names[isZh ? 0 : 1], tag };
}

/** Each language shows its own currency only. */
export function formatPrice(price: { cny: number; usd: number }, isZh: boolean): string {
  if (!isZh) return `$${price.usd.toFixed(2)}`;
  return `¥${Number.isInteger(price.cny) ? price.cny : price.cny.toFixed(2)}`;
}

/** Chinese pages pay with Alipay when the backend has it; otherwise Creem charges in USD */
export function paysWithAlipay(store: Pick<CreditStore, "alipayEnabled"> | null, isZh: boolean): boolean {
  return isZh && Boolean(store?.alipayEnabled);
}

/** The ¥0.01 test purchase, where it can be paid: Alipay only, so Chinese pages only */
export function getTestPack(store: CreditStore | null, isZh: boolean): TestPack | null {
  return paysWithAlipay(store, isZh) ? store?.testPack ?? null : null;
}

/** Why the backend refused a test purchase, or null when the error is about something else */
export function getTestPackError(err: unknown, isZh: boolean): string | null {
  const code = err instanceof HttpError ? err.body?.code : undefined;
  if (code === "TEST_PACK_USED") {
    return isZh ? "每个账号只能测试支付一次，你已经付过了" : "Each account can make the test payment once, and yours already has";
  }
  if (code === "TEST_PACK_ALIPAY_ONLY") {
    return isZh ? "测试支付只能用支付宝，目前没有开通" : "The test payment needs Alipay. Switch the page to Chinese to pay";
  }
  return null;
}

export type CheckoutResult =
  | { provider: "creem"; url: string; orderId?: number }
  /** url is the phone payment page; qrcodeUrl is the QR code a PC shows (Xunhupay no longer takes PCs to url) */
  | { provider: "alipay"; url: string; qrcodeUrl: string; orderId: number; priceCny?: string };

function toCheckoutResult(data: Record<string, unknown> | undefined): CheckoutResult {
  const url = typeof data?.url === "string" ? data.url : "";
  const qrcodeUrl = typeof data?.qrcodeUrl === "string" ? data.qrcodeUrl : "";
  const orderId = typeof data?.orderId === "number" ? data.orderId : undefined;
  if (data?.provider === "alipay" && orderId !== undefined && (url || qrcodeUrl)) {
    const priceCny = typeof data.priceCny === "string" ? data.priceCny : undefined;
    return { provider: "alipay", url, qrcodeUrl, orderId, priceCny };
  }
  if (!url) throw new Error("Checkout URL missing");
  return { provider: "creem", url, orderId };
}

/**
 * Starts a checkout for `quantity` packs. The backend picks Alipay or Creem from the language. Until the
 * backend with /credits/checkout is live, fall back to the Creem-only endpoint, which sells one pack.
 */
export async function startCreditCheckout(packId: string, locale: string, quantity = 1): Promise<CheckoutResult> {
  try {
    const res = await http.post<{ data?: Record<string, unknown> }>("/api/credits/checkout", { packId, locale, quantity });
    return toCheckoutResult(res.data);
  } catch (err) {
    if (quantity > 1 || !(err instanceof HttpError && err.status === 404)) throw err;
    const res = await http.post<{ data?: Record<string, unknown> }>("/api/credits/creem-checkout", { packId, locale });
    return toCheckoutResult({ ...res.data, provider: "creem" });
  }
}

/** Opens a fresh checkout for an unpaid order; the backend hides the old order */
export async function resumeCreditCheckout(orderId: number, locale: string): Promise<CheckoutResult> {
  const res = await http.post<{ data?: Record<string, unknown> }>(`/api/credits/orders/${orderId}/resume`, { locale });
  return toCheckoutResult(res.data);
}

/** Asks the backend to check an Alipay order with Xunhupay; credits are granted if it was paid */
export async function syncCreditOrder(orderId: number): Promise<string> {
  const res = await http.post<{ data?: { status?: string } }>(`/api/credits/orders/${orderId}/sync`, {});
  return res.data?.status || "pending";
}

/** Phones open Alipay's payment page; desktops show a QR code to scan with the Alipay app */
export function isPhoneDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPod|iPad|Mobile|HarmonyOS/i.test(navigator.userAgent);
}
