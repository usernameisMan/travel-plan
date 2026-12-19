import * as crypto from "crypto";

/**
 * Xunhupay (虎皮椒) Alipay gateway, used for credit packs bought by Chinese-language visitors.
 * Docs: https://www.xunhupay.com/doc/api/pay.html, /search.html, /refund.html
 */

const DEFAULT_API_BASE_URL = "https://api.xunhupay.com";
const REQUEST_TIMEOUT_MS = 10000;

export function getXunhupayConfig() {
  const appId = (process.env.XUNHUPAY_APPID || "").trim();
  const appSecret = (process.env.XUNHUPAY_APPSECRET || "").trim();
  const baseUrl = (process.env.XUNHUPAY_API_BASE_URL || DEFAULT_API_BASE_URL).trim().replace(/\/$/, "");
  const notifyUrl = (process.env.XUNHUPAY_NOTIFY_URL || "").trim();
  const missingConfig = [...(appId ? [] : ["XUNHUPAY_APPID"]), ...(appSecret ? [] : ["XUNHUPAY_APPSECRET"])];
  return { enabled: missingConfig.length === 0, missingConfig, appId, appSecret, baseUrl, notifyUrl };
}

type Params = Record<string, unknown>;

/**
 * Xunhupay signature: drop `hash` and empty values, sort keys in ASCII order, join as
 * `k=v&k=v` without URL-encoding, append the APPSECRET and take the lowercase MD5.
 */
export function signXunhupay(params: Params, appSecret: string): string {
  const joined = Object.keys(params)
    .filter((key) => key !== "hash")
    .filter((key) => {
      const value = params[key];
      return value !== null && value !== undefined && value !== "" && typeof value !== "object";
    })
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return crypto.createHash("md5").update(joined + appSecret, "utf8").digest("hex");
}

export function verifyXunhupayHash(params: Params, appSecret: string): boolean {
  const received = typeof params.hash === "string" ? params.hash.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{32}$/.test(received)) return false;
  const a = Buffer.from(signXunhupay(params, appSecret), "hex");
  const b = Buffer.from(received, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function nonce(): string {
  return crypto.randomBytes(12).toString("hex");
}

async function postSigned(path: string, fields: Record<string, string>, appSecret: string): Promise<any> {
  const body = { ...fields, time: String(Math.floor(Date.now() / 1000)), nonce_str: nonce() };
  const payload = { ...body, hash: signXunhupay(body, appSecret) };
  const resp = await fetch(`${getXunhupayConfig().baseUrl}${path}`, {
    method: "POST",
    // The pay doc says "post (json)"; its PHP SDK also posts a JSON body
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await resp.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Xunhupay ${path} returned non-JSON (HTTP ${resp.status}): ${text.slice(0, 200)}`);
  }
}

export interface XunhupayPayment {
  /** Payment page for phones (Xunhupay no longer supports it on PC) */
  url: string;
  /** QR code image for PC; valid for about 5 minutes */
  qrcodeUrl: string;
}

/**
 * The only product title sent to Xunhupay, for every order. Payment requests must not carry words
 * about credits, points, top-ups, codes or cards, so no caller gets to choose the title.
 * No emoji or "%" allowed.
 */
const XUNHUPAY_ORDER_TITLE = "PlanPinGo 行程规划工具服务";

export async function createXunhupayPayment(input: {
  tradeOrderId: string;
  totalFeeCny: string;
  notifyUrl: string;
  returnUrl: string;
  callbackUrl: string;
  attach?: string;
}): Promise<{ ok: true; payment: XunhupayPayment } | { ok: false; message: string }> {
  const config = getXunhupayConfig();
  const data = await postSigned(
    "/payment/do.html",
    {
      version: "1.1",
      appid: config.appId,
      trade_order_id: input.tradeOrderId,
      total_fee: input.totalFeeCny,
      title: XUNHUPAY_ORDER_TITLE,
      notify_url: input.notifyUrl,
      return_url: input.returnUrl,
      callback_url: input.callbackUrl,
      plugins: "planpingo",
      ...(input.attach ? { attach: input.attach } : {}),
    },
    config.appSecret
  );
  if (Number(data?.errcode) !== 0 || (!data?.url && !data?.url_qrcode)) {
    return { ok: false, message: String(data?.errmsg || "Xunhupay payment creation failed") };
  }
  return { ok: true, payment: { url: String(data.url || ""), qrcodeUrl: String(data.url_qrcode || "") } };
}

/** Query status: OD = paid, WP = waiting for payment, CD = cancelled */
export async function queryXunhupayOrder(tradeOrderId: string): Promise<{ status: string; openOrderId: string } | null> {
  const config = getXunhupayConfig();
  const data = await postSigned(
    "/payment/query.html",
    { appid: config.appId, out_trade_order: tradeOrderId },
    config.appSecret
  );
  if (Number(data?.errcode) !== 0 || !data?.data) {
    console.warn(`[Xunhupay] Query for ${tradeOrderId} failed:`, data?.errmsg);
    return null;
  }
  return { status: String(data.data.status || ""), openOrderId: String(data.data.open_order_id || "") };
}
