import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import * as crypto from "crypto";
import { AppDataSource } from "../lib/data-source";
import { ensureCreatorTables } from "../lib/creator-tables";
import {
  isAdminDisabled,
  isCodeGatedPacket,
  isPurchaseActive,
  MINTABLE_PASS_TYPES,
  ROUTE_PASS_DURATION_MS,
  type PassType,
} from "../lib/access";
import { getCreatorPublicId, loadCreatorRefs, loadSubscriptions } from "../lib/creators";
import { Packet } from "../lib/entities/Packet";
import { sanitizeContact, visibleContact } from "../lib/contact";
import { optionalAuth } from "./middleware/auth";
import { ItineraryDay } from "../lib/entities/ItineraryDay";
import { Marker } from "../lib/entities/Marker";
import { PacketFavorites } from "../lib/entities/PacketFavorites";
import { PacketPurchase } from "../lib/entities/PacketPurchase";
import { Orders } from "../lib/entities/Orders";
import { EntityManager, In, IsNull, Not } from "typeorm";
import { v4 as uuidV4 } from "uuid";
import {
  createXunhupayPayment,
  getXunhupayConfig,
  queryXunhupayOrder,
  verifyXunhupayHash,
} from "../lib/xunhupay";
import { claimTestPackCredit, hasPaidTestPack, TEST_PACK } from "../lib/test-payment";

const publicRouter: ExpressRouter = Router();
const authRouter: ExpressRouter = Router();

// There is one kind of credit: 1 credit = one 7-day pass, about ¥3 (see CREDIT_PACKS).
// Only "7day" can still be created (MINTABLE_PASS_TYPES). The retired types keep their old cost here
// because legacy balances are converted with it and older clients still read every key.
export const CODE_CREDIT_COST: Record<PassType, number> = { "7day": 1, "1day": 1, permanent: 6, creator_month: 6 };

interface CreditPackDef {
  id: string;
  credits: number;
  /** Price shown to Chinese visitors and charged by Alipay (Xunhupay). Creem always charges priceUsdCents */
  priceCny: number;
  priceUsdCents: number;
  /** Highlighted as the recommended pack */
  featured?: boolean;
  envProductKey: string;
}

// Anchored at about ¥3 / $3 per credit, bigger packs a little cheaper. Both currencies are set by hand,
// not converted: running costs differ in and outside China. New ids, so no cached Creem product
// with an old price is reused.
const CREDIT_PACKS: CreditPackDef[] = [
  { id: "pack_5", credits: 5, priceCny: 15, priceUsdCents: 1500, envProductKey: "CREEM_PRODUCT_PACK_5" },
  { id: "pack_10", credits: 10, priceCny: 29, priceUsdCents: 2900, featured: true, envProductKey: "CREEM_PRODUCT_PACK_10" },
  { id: "pack_20", credits: 20, priceCny: 56, priceUsdCents: 5600, envProductKey: "CREEM_PRODUCT_PACK_20" },
  { id: "pack_50", credits: 50, priceCny: 135, priceUsdCents: 13500, envProductKey: "CREEM_PRODUCT_PACK_50" },
];

// Packs no longer for sale. A pending order may still be paid, and old orders still show their credits
const LEGACY_PACK_CREDITS: Record<string, number> = {
  credits_5: 5,
  credits_20: 20,
  credits_60: 60,
  credits_150: 150,
  credits_2: 2,
  credits_10: 10,
  credits_30: 30,
  credits_120: 120,
  day_2: 2,
  day_10: 10,
  day_50: 50,
  perm_1: 1 * CODE_CREDIT_COST.permanent,
  perm_5: 5 * CODE_CREDIT_COST.permanent,
  perm_20: 20 * CODE_CREDIT_COST.permanent,
};

/** Most packs one order may contain, so a typo cannot create a huge payment */
const MAX_PACKS_PER_ORDER = 20;

/** Packs asked for by a checkout request: 1 when not sent (older clients), null when invalid */
function parsePackCount(raw: unknown): number | null {
  if (raw === undefined || raw === null) return 1;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= MAX_PACKS_PER_ORDER ? raw : null;
}

/** Current packs have a fixed USD price; older orders only stored the CNY price */
function getOrderPriceUsd(
  itemType: string,
  itemId: string,
  quantity: number,
  totalPriceCny: number,
  rate: number
): number {
  // Never sold in USD, and the USD floor below would show ¥0.01 as $1.00
  if (itemType === "credit_pack" && itemId === TEST_PACK.id) return 0;
  const pack = itemType === "credit_pack" ? CREDIT_PACKS.find((p) => p.id === itemId) : undefined;
  const count = getOrderPackCount(itemId, quantity);
  if (pack && totalPriceCny === pack.priceCny * count) return (pack.priceUsdCents * count) / 100;
  return totalPriceCny > 0 ? cnyToUsdCents(totalPriceCny, rate) / 100 : 0;
}

function getPackCredits(packId: string): number | null {
  if (packId === TEST_PACK.id) return TEST_PACK.credits;
  return CREDIT_PACKS.find((p) => p.id === packId)?.credits ?? LEGACY_PACK_CREDITS[packId] ?? null;
}

/**
 * How many packs a credit-pack order contains. orders.quantity holds the order's total credits, so
 * several packs show as a multiple of the pack size. Anything else (some old orders) is one pack.
 */
function getOrderPackCount(packId: string, quantity: unknown): number {
  const unit = getPackCredits(packId);
  const total = Number(quantity);
  if (packId === TEST_PACK.id || !unit || !Number.isInteger(total) || total < unit || total % unit !== 0) return 1;
  return total / unit;
}

/** Total credits of a credit-pack order, or null when its pack is unknown */
function getOrderCredits(packId: string, quantity: unknown): number | null {
  const unit = getPackCredits(packId);
  return unit === null ? null : unit * getOrderPackCount(packId, quantity);
}

const CREEM_MIN_PRICE_CENTS = 100;

// Shown on Creem's checkout page and receipts, so it carries both languages
function getCreemProductName(pack: CreditPackDef): string {
  return `PlanPinGo - ${pack.credits} Credits (${pack.credits}个分享额度)`;
}

let staleProductCachePruned = false;

/** Drops cached Creem product IDs of packs that are no longer sold (once per server instance) */
async function pruneStaleProductCache(): Promise<void> {
  if (staleProductCachePruned) return;
  await AppDataSource.query(`DELETE FROM creem_saas_product_cache WHERE NOT (pack_id = ANY($1::text[]))`, [
    CREDIT_PACKS.map((p) => p.id),
  ]);
  staleProductCachePruned = true;
}

function getCreemConfig() {
  const apiKey = (process.env.CREEM_API_KEY || "").trim();
  const isTest = apiKey.startsWith("creem_test_");
  const baseUrl = (
    process.env.CREEM_API_BASE_URL ||
    (isTest ? "https://test-api.creem.io/v1" : "https://api.creem.io/v1")
  ).replace(/\/$/, "");
  const webhookSecret = (process.env.CREEM_WEBHOOK_SECRET || "").trim();
  const cnyToUsdRate = parseFloat(process.env.CNY_TO_USD_RATE || "7.2") || 7.2;
  // Without the webhook secret a buyer would pay and never receive credits, so both are required
  const missingConfig = [
    ...(apiKey ? [] : ["CREEM_API_KEY"]),
    ...(webhookSecret ? [] : ["CREEM_WEBHOOK_SECRET"]),
  ];
  return {
    enabled: missingConfig.length === 0,
    missingConfig,
    apiKey,
    baseUrl,
    mode: isTest ? "test" : "live",
    webhookSecret,
    cnyToUsdRate,
  };
}

function cnyToUsdCents(cny: number, rate: number): number {
  const usd = cny / (rate > 0 ? rate : 7.2);
  return Math.max(CREEM_MIN_PRICE_CENTS, Math.round(usd * 100));
}

function formatPack(pack: CreditPackDef) {
  return {
    id: pack.id,
    credits: pack.credits,
    priceCny: pack.priceCny,
    priceUsd: pack.priceUsdCents / 100,
    featured: Boolean(pack.featured),
  };
}

// The create-checkout API has no language field. Creem's own embed SDK forces the language by adding
// `locale` (a BCP47 tag) to checkout_url, so the hosted page gets the same parameter
const CHECKOUT_LOCALES: Record<string, string> = { zh: "zh-CN", en: "en" };

function withCheckoutLocale(checkoutUrl: string, rawLocale: unknown): string {
  const lang = typeof rawLocale === "string" ? rawLocale.trim().toLowerCase().split(/[-_]/)[0] : "";
  const locale = CHECKOUT_LOCALES[lang];
  if (!locale) return checkoutUrl;
  try {
    const url = new URL(checkoutUrl);
    url.searchParams.set("locale", locale);
    return url.toString();
  } catch {
    return checkoutUrl;
  }
}

/**
 * Prefill for Creem's checkout page. Creem accepts `email` and `name` here (and `id`, which we do not use).
 * Access tokens for our API usually carry no email claim, so fall back to Auth0's /userinfo with the same token.
 */
async function resolveCheckoutCustomer(req: Request): Promise<{ email: string; name?: string } | null> {
  let email = typeof req.user?.email === "string" ? req.user.email.trim() : "";
  let name = typeof req.user?.name === "string" ? req.user.name.trim() : "";

  const issuer = typeof req.auth?.payload?.iss === "string" ? req.auth.payload.iss : "";
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!email && issuer && token) {
    try {
      const resp = await fetch(`${issuer.replace(/\/$/, "")}/userinfo`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(3000),
      });
      if (resp.ok) {
        const info = (await resp.json()) as Record<string, unknown>;
        if (typeof info.email === "string") email = info.email.trim();
        if (!name) {
          const infoName = info.name || info.nickname;
          if (typeof infoName === "string") name = infoName.trim();
        }
      }
    } catch (error) {
      console.warn("[Creem] Could not read the buyer's email from Auth0:", error);
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  // Auth0 sets the name to the email address for password sign-ups; that is not a real name
  const realName = name && !name.includes("@") ? name.slice(0, 100) : "";
  return realName ? { email, name: realName } : { email };
}

function verifyCreemSignature(rawBody: string, sigHeader: string, secret: string): boolean {
  const computed = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const cleanHeader = sigHeader.trim().replace(/^sha256=/i, "");
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(cleanHeader, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// `day_credits` holds the single balance (a 1-day code has always cost 1). `perm_credits` is only
// filled by accounts from before credits were unified; it is converted the first time it is read.
export async function ensureUserCreditAccount(userId: string): Promise<{ balance: number }> {
  await AppDataSource.query(
    `INSERT INTO user_code_credits (user_id, day_credits, perm_credits)
     VALUES ($1, 2, 0)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
  const readAccount = `SELECT day_credits AS "balance", perm_credits AS "legacyPerm"
                       FROM user_code_credits WHERE user_id = $1`;
  const [account] = await AppDataSource.query(readAccount, [userId]);
  if (Number(account?.legacyPerm || 0) === 0) return { balance: Number(account?.balance || 0) };

  return AppDataSource.transaction(async (manager) => {
    // Read again under a lock, so concurrent requests cannot convert the same credits twice
    const [locked] = await manager.query(`${readAccount} FOR UPDATE`, [userId]);
    const legacyPerm = Number(locked.legacyPerm);
    const converted = legacyPerm * CODE_CREDIT_COST.permanent;
    const balance = Number(locked.balance) + converted;
    if (legacyPerm > 0) {
      await manager.query(
        `UPDATE user_code_credits SET day_credits = $1, perm_credits = 0, updated_at = NOW() WHERE user_id = $2`,
        [balance, userId]
      );
      await manager.query(
        `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, note)
         VALUES ($1, 'credit', $2, 'credit_unification', $3)`,
        [userId, converted, `${legacyPerm} permanent-card credits`]
      );
    }
    return { balance };
  });
}

function listCreditTransactions(userId: string) {
  return AppDataSource.query(
    `SELECT id, pass_type AS "passType", delta, tx_type AS "txType", packet_id AS "packetId", note, created_at AS "createdAt"
     FROM credit_transactions
     WHERE user_id = $1 AND tx_type <> 'admin_adjust'
     ORDER BY created_at DESC, id DESC
     LIMIT 30`,
    [userId]
  );
}

export function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function generateRedeemCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const part = () =>
    Array.from({ length: 4 }, () => chars.charAt(crypto.randomInt(0, chars.length))).join("");
  return `PPG-${part()}-${part()}`;
}

function sanitizeReturnOrigin(rawOrigin: unknown): string {
  const fallback = "https://planpingo.site";
  if (typeof rawOrigin !== "string") return fallback;
  try {
    const parsed = new URL(rawOrigin);
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === "planpingo.site" ||
      host.endsWith(".planpingo.site") ||
      host.endsWith(".vercel.app") ||
      host === "localhost" ||
      host === "127.0.0.1";
    if (!allowed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
      return fallback;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
}

// ─── PUBLIC: GET /api/credits/packs — Official 1st-Party SaaS Credit Packs ──
publicRouter.get("/credits/packs", async (_req: Request, res: Response) => {
  const creem = getCreemConfig();
  const alipay = getXunhupayConfig();
  res.json({
    success: true,
    data: {
      creemEnabled: creem.enabled,
      // Variable names only, so a deployment can be checked without reading its logs
      missingConfig: creem.missingConfig,
      // Chinese-language visitors pay with Alipay through Xunhupay when it is configured
      alipayEnabled: alipay.enabled,
      alipayMissingConfig: alipay.missingConfig,
      codeCosts: CODE_CREDIT_COST,
      mintablePassTypes: MINTABLE_PASS_TYPES,
      packs: CREDIT_PACKS.map(formatPack),
      maxPacksPerOrder: MAX_PACKS_PER_ORDER,
      // Kept out of packs so it never counts towards the price per credit. Alipay only
      testPack: alipay.enabled ? TEST_PACK : null,
    },
  });
});

// ─── PUBLIC: GET /api/marketplace/:id/extras (reviews + creator contact, contact only when signed in) ─
publicRouter.get("/marketplace/:id/extras", optionalAuth, async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const packetId = parseId(req.params.id);
    if (packetId === null) {
      return res.status(400).json({ success: false, message: "Invalid route ID" });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });
    if (!packet || !packet.isPublic || isAdminDisabled(packet)) {
      return res.status(404).json({ success: false, message: "Route not found" });
    }

    const [reviews, profileRows, packetContactRows] = await Promise.all([
      AppDataSource.query(
        `SELECT id, packet_id AS "packetId", user_name AS "userName", rating, comment, created_at AS "createdAt"
         FROM guide_reviews
         WHERE packet_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [packetId]
      ),
      AppDataSource.query(
        `SELECT display_name AS "displayName", bio, contact_info AS "contactInfo"
         FROM creator_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [packet.userId]
      ),
      AppDataSource.query(
        `SELECT contact_info AS "contactInfo" FROM packet_contacts WHERE packet_id = $1 LIMIT 1`,
        [packetId]
      ),
    ]);

    const reviewCount = reviews.length;
    const avgRating =
      reviewCount > 0
        ? Number(
            (
              reviews.reduce((sum: number, r: any) => sum + Number(r.rating || 0), 0) / reviewCount
            ).toFixed(1)
          )
        : 0;

    const baseProfile = profileRows[0] || {};
    const packetContact = packetContactRows?.[0]?.contactInfo || "";

    res.json({
      success: true,
      data: {
        reviews,
        reviewCount,
        avgRating,
        creatorProfile: {
          id: packet.userId ? getCreatorPublicId(packet.userId) : null,
          displayName: (baseProfile.displayName || "").trim(),
          bio: baseProfile.bio || "",
          contactInfo: visibleContact(packetContact || baseProfile.contactInfo || "", req.user?.sub),
        },
        contactRequiresLogin: !req.user?.sub,
      },
    });
  } catch (error) {
    console.error("Error fetching route extras:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── PUBLIC: POST /api/payments/creem/webhook — 1st-Party SaaS Credit Fulfillment ─
publicRouter.post("/payments/creem/webhook", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const creem = getCreemConfig();
    if (!creem.webhookSecret) {
      console.error("[Creem Webhook] CREEM_WEBHOOK_SECRET is not configured — rejecting request");
      return res.status(503).json({ success: false, message: "Webhook secret not configured" });
    }

    const sigHeader = req.headers["creem-signature"];
    const rawBody: string = (req as any).rawBody || "";
    if (
      !rawBody ||
      typeof sigHeader !== "string" ||
      !verifyCreemSignature(rawBody, sigHeader, creem.webhookSecret)
    ) {
      return res.status(401).json({ success: false, message: "Invalid Creem webhook signature" });
    }

    const event = req.body || {};
    const eventType = String(event.eventType || event.type || "");
    const obj = event.object || event.data?.object || event.data || {};

    if (eventType === "checkout.completed" || eventType === "order.paid") {
      const metadata = obj.metadata || obj.order?.metadata || {};
      const orderIdRaw = metadata.orderId
        ? String(metadata.orderId)
        : obj.request_id
        ? String(obj.request_id)
        : "";
      const checkoutId = String(obj.id || obj.checkout_id || obj.order?.id || "");

      if (!orderIdRaw || !/^\d+$/.test(orderIdRaw) || !checkoutId) {
        return res.status(400).json({ success: false, message: "Missing order reference in webhook" });
      }

      const orderIdNum = Number(orderIdRaw);
      const result = await grantCreditPackOrder(orderIdNum, (packId) => `Creem ${packId} (${checkoutId})`);
      const duplicate = result === "duplicate";
      if (duplicate) return res.json({ received: true, duplicate: true });
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Creem webhook error:", error);
    res.status(500).json({ success: false, message: "Webhook error" });
  }
});

type GrantResult = "granted" | "duplicate" | "ignored";

/**
 * Marks a paid credit-pack order as paid and adds its credits, once. Shared by the Creem webhook,
 * the Xunhupay notify and the Xunhupay status sync, so whichever lands first grants the credits.
 */
async function grantCreditPackOrder(orderId: number, note: (packId: string) => string): Promise<GrantResult> {
  return AppDataSource.transaction<GrantResult>(async (manager) => {
    // Lock the order so concurrent deliveries cannot grant credits twice
    const [order] = await manager.query(
      `SELECT id, buyer_id AS "buyerId", item_id AS "itemId", item_type AS "itemType", quantity, status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );
    if (!order || order.itemType !== "credit_pack") {
      console.error(`[Credits] Order ${orderId} is not a credit pack order — ignored`);
      return "ignored";
    }
    // A cancelled order was only hidden by the buyer; paying its old checkout still grants the credits
    if (order.status !== "pending" && order.status !== "cancelled") return "duplicate";

    const packId = String(order.itemId);
    const credits = getOrderCredits(packId, order.quantity);
    if (credits === null) {
      // Roll back and return 500 so a paid order is retried instead of silently dropped
      throw new Error(`Unknown credit pack "${packId}" on order ${orderId}`);
    }

    await manager.query(`UPDATE orders SET status = 'paid', updated_at = NOW() WHERE id = $1`, [orderId]);

    if (packId === TEST_PACK.id && !(await claimTestPackCredit(manager, order.buyerId, orderId))) {
      console.warn(`[Credits] Test order ${orderId} paid, but its account already had the test credit — none added`);
      return "ignored";
    }

    await manager.query(
      `INSERT INTO user_code_credits (user_id, day_credits, total_day_purchased, updated_at)
       VALUES ($1, $2, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         day_credits = user_code_credits.day_credits + EXCLUDED.day_credits,
         total_day_purchased = user_code_credits.total_day_purchased + EXCLUDED.total_day_purchased,
         updated_at = NOW()`,
      [order.buyerId, credits]
    );
    await manager.query(
      `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, order_id, note)
       VALUES ($1, 'credit', $2, 'credit_pack_purchase', $3, $4)`,
      [order.buyerId, credits, orderId, note(packId)]
    );
    return "granted";
  });
}

/** Alipay orders are numbered ALI-…; this prefix is also the trade_order_id sent to Xunhupay */
const ALIPAY_ORDER_PREFIX = "ALI-";

/** Order amounts are stored with 2 decimals; Xunhupay may send "89" or "89.00" */
function sameCnyAmount(a: unknown, b: unknown): boolean {
  const x = Math.round(parseFloat(String(a)) * 100);
  const y = Math.round(parseFloat(String(b)) * 100);
  return Number.isFinite(x) && x === y;
}

// ─── PUBLIC: POST /api/payments/xunhupay/notify — Alipay (Xunhupay) payment notification ─
// Form-encoded. Xunhupay retries unless the body is exactly "success".
publicRouter.post("/payments/xunhupay/notify", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const config = getXunhupayConfig();
    if (!config.enabled) {
      console.error("[Xunhupay Notify] XUNHUPAY_APPID / XUNHUPAY_APPSECRET not configured — rejecting");
      return res.status(503).type("text/plain").send("not configured");
    }
    const body: Record<string, unknown> = req.body || {};
    if (!verifyXunhupayHash(body, config.appSecret) || String(body.appid || "") !== config.appId) {
      console.error("[Xunhupay Notify] Invalid signature or appid");
      return res.status(401).type("text/plain").send("invalid sign");
    }

    const tradeOrderId = String(body.trade_order_id || "");
    const status = String(body.status || "");
    if (status !== "OD") {
      // CD / RD / UD are refund states. Refunds are handled by hand in the Xunhupay dashboard for now
      console.warn(`[Xunhupay Notify] Order ${tradeOrderId} status ${status} — logged only`);
      return res.type("text/plain").send("success");
    }

    const order = await AppDataSource.getRepository(Orders).findOne({
      where: { orderNumber: tradeOrderId, itemType: "credit_pack" },
    });
    if (!order || !tradeOrderId.startsWith(ALIPAY_ORDER_PREFIX)) {
      console.error(`[Xunhupay Notify] Unknown order ${tradeOrderId} — ignored`);
      return res.type("text/plain").send("success");
    }
    if (!sameCnyAmount(body.total_fee, order.totalPrice)) {
      console.error(
        `[Xunhupay Notify] Amount mismatch on ${tradeOrderId}: paid ${body.total_fee}, order ${order.totalPrice}`
      );
      return res.status(400).type("text/plain").send("amount mismatch");
    }

    const openOrderId = String(body.open_order_id || body.transaction_id || "");
    await grantCreditPackOrder(order.id, (packId) => `Alipay ${packId} (${openOrderId})`);
    res.type("text/plain").send("success");
  } catch (error) {
    console.error("Xunhupay notify error:", error);
    res.status(500).type("text/plain").send("error");
  }
});

// ─── AUTH: GET /api/credits/me — Balance and history for the credit store ─────
authRouter.get("/credits/me", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    // Sequential on purpose: reading the account may add a conversion entry to the history
    const { balance } = await ensureUserCreditAccount(userId);
    const [transactions, testPackUsed] = await Promise.all([listCreditTransactions(userId), hasPaidTestPack(userId)]);
    res.json({ success: true, data: { balance, transactions, testPackUsed } });
  } catch (error) {
    console.error("Error fetching credits:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

type CheckoutResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; body: Record<string, unknown> };

/** Creates a pending order for `count` packs and a Creem checkout for it */
async function createCreditCheckout(
  req: Request,
  userId: string,
  pack: CreditPackDef,
  count: number
): Promise<CheckoutResult> {
  const creem = getCreemConfig();
  if (!creem.enabled) {
    return {
      ok: false,
      status: 503,
      body: {
        success: false,
        creemEnabled: false,
        missingConfig: creem.missingConfig,
        message: `支付暂未开通，后端缺少环境变量：${creem.missingConfig.join("、")}`,
      },
    };
  }

  const priceCents = pack.priceUsdCents;
  const currency = "USD";
  const productName = getCreemProductName(pack);
  await pruneStaleProductCache().catch((error) => {
    console.warn("[Creem] Could not prune stale product cache:", error);
  });

  // Resolve fixed Creem product ID (env override first, else cached 1st-party SaaS product)
  let creemProductId = (process.env[pack.envProductKey] || "").trim();
  if (!creemProductId) {
    const cached = await AppDataSource.query(
      `SELECT creem_product_id AS "productId"
       FROM creem_saas_product_cache
       WHERE pack_id = $1 AND price_cents = $2 AND currency = $3 AND creem_mode = $4 AND product_name = $5
       LIMIT 1`,
      [pack.id, priceCents, currency, creem.mode, productName]
    );
    if (cached[0]?.productId) {
      creemProductId = cached[0].productId;
    }
  }

  if (!creemProductId) {
    const prodResp = await fetch(`${creem.baseUrl}/products`, {
      method: "POST",
      headers: {
        "x-api-key": creem.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: productName,
        description:
          `${pack.credits} PlanPinGo credits for creating access codes to your own travel maps. ` +
          `${pack.credits} 个 PlanPinGo 分享额度，用于为你的旅行路线生成分享码。`,
        price: priceCents,
        currency,
        billing_type: "onetime",
        tax_mode: "inclusive",
        tax_category: "saas",
      }),
    });
    const prodData = (await prodResp.json()) as any;
    if (!prodResp.ok || !prodData?.id) {
      console.error("[Creem] SaaS product creation error:", prodData);
      return {
        ok: false,
        status: 502,
        body: {
          success: false,
          message: prodData?.message || "Creem SaaS 商品初始化失败，请检查 CREEM_API_KEY",
        },
      };
    }
    creemProductId = String(prodData.id);

    await AppDataSource.query(
      `INSERT INTO creem_saas_product_cache (pack_id, price_cents, currency, creem_mode, creem_product_id, product_name)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (pack_id, price_cents, currency, creem_mode)
       DO UPDATE SET creem_product_id = EXCLUDED.creem_product_id, product_name = EXCLUDED.product_name, created_at = NOW()`,
      [pack.id, priceCents, currency, creem.mode, creemProductId, productName]
    );
  }

  const orderRepo = AppDataSource.getRepository(Orders);
  const pendingOrder = await orderRepo.save(
    orderRepo.create({
      orderNumber: `CRD-${Date.now()}-${crypto.randomInt(100, 999)}`,
      buyerId: userId,
      sellerId: "planpingo_saas",
      itemId: pack.id,
      itemType: "credit_pack",
      // Total credits; getOrderPackCount reads the number of packs back from it
      quantity: pack.credits * count,
      totalPrice: (pack.priceCny * count).toFixed(2),
      status: "pending",
    })
  );

  const safeOrigin = sanitizeReturnOrigin(req.headers.origin);
  const successUrl = `${safeOrigin}/credits?paid=1`;
  const customer = await resolveCheckoutCustomer(req);

  const checkoutResp = await fetch(`${creem.baseUrl}/checkouts`, {
    method: "POST",
    headers: {
      "x-api-key": creem.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      product_id: creemProductId,
      // Creem charges the product price times units
      units: count,
      request_id: String(pendingOrder.id),
      success_url: successUrl,
      ...(customer ? { customer } : {}),
      metadata: {
        orderId: String(pendingOrder.id),
        packId: pack.id,
        credits: String(pack.credits * count),
        buyerId: userId,
      },
    }),
  });

  const checkoutData = (await checkoutResp.json()) as any;
  if (!checkoutResp.ok || !checkoutData?.checkout_url) {
    console.error("[Creem] Checkout creation error:", checkoutData);
    return {
      ok: false,
      status: 502,
      body: {
        success: false,
        message: checkoutData?.message || "Creem 结账会话创建失败，请稍后重试",
      },
    };
  }

  return {
    ok: true,
    data: {
      url: withCheckoutLocale(checkoutData.checkout_url, req.body?.locale),
      checkoutId: checkoutData.id,
      orderId: pendingOrder.id,
      chargedUsd: ((priceCents * count) / 100).toFixed(2),
      priceCny: (pack.priceCny * count).toFixed(2),
    },
  };
}


/** Xunhupay's notify URL must reach this backend; it can be pinned with XUNHUPAY_NOTIFY_URL */
function getXunhupayNotifyUrl(req: Request): string {
  const pinned = getXunhupayConfig().notifyUrl;
  if (pinned) return pinned;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return `${proto}://${host}/api/payments/xunhupay/notify`;
}

/** Creates a pending order for `count` packs and a Xunhupay Alipay payment for it, charged in CNY */
async function createAlipayCheckout(
  req: Request,
  userId: string,
  pack: Pick<CreditPackDef, "id" | "credits" | "priceCny">,
  count: number
): Promise<CheckoutResult> {
  const orderRepo = AppDataSource.getRepository(Orders);
  const pendingOrder = await orderRepo.save(
    orderRepo.create({
      // Also the trade_order_id at Xunhupay: max 32 chars, letters, digits and "-"
      orderNumber: `${ALIPAY_ORDER_PREFIX}${Date.now()}-${crypto.randomInt(100, 999)}`,
      buyerId: userId,
      sellerId: "planpingo_saas",
      itemId: pack.id,
      itemType: "credit_pack",
      // Total credits; getOrderPackCount reads the number of packs back from it
      quantity: pack.credits * count,
      totalPrice: (pack.priceCny * count).toFixed(2),
      status: "pending",
    })
  );

  const safeOrigin = sanitizeReturnOrigin(req.headers.origin);
  const result = await createXunhupayPayment({
    tradeOrderId: pendingOrder.orderNumber,
    totalFeeCny: pendingOrder.totalPrice,
    notifyUrl: getXunhupayNotifyUrl(req),
    returnUrl: `${safeOrigin}/credits?paid=1&order=${pendingOrder.id}`,
    callbackUrl: `${safeOrigin}/credits`,
    attach: String(pendingOrder.id),
  });
  if (!result.ok) {
    console.error("[Xunhupay] Payment creation error:", result.message);
    await cancelPendingCreditOrder(pendingOrder.id);
    return { ok: false, status: 502, body: { success: false, message: "支付宝订单创建失败，请稍后重试" } };
  }

  return {
    ok: true,
    data: {
      provider: "alipay",
      // Phones open this page; PCs show qrcodeUrl to scan with the Alipay app
      url: result.payment.url,
      qrcodeUrl: result.payment.qrcodeUrl,
      orderId: pendingOrder.id,
      priceCny: pendingOrder.totalPrice,
    },
  };
}

/** Chinese-language visitors pay with Alipay when it is configured; everyone else uses Creem */
function paysWithAlipay(req: Request): boolean {
  const rawLocale = req.body?.locale;
  const lang = typeof rawLocale === "string" ? rawLocale.trim().toLowerCase().split(/[-_]/)[0] : "";
  return lang === "zh" && getXunhupayConfig().enabled;
}

function createCheckoutForLocale(
  req: Request,
  userId: string,
  pack: CreditPackDef,
  count: number
): Promise<CheckoutResult> {
  return paysWithAlipay(req)
    ? createAlipayCheckout(req, userId, pack, count)
    : createCreemCheckout(req, userId, pack, count);
}

/** The ¥0.01 test purchase: Alipay only, once per account (enforced again when the credit is granted) */
async function createTestPackCheckout(req: Request, userId: string): Promise<CheckoutResult> {
  if (!paysWithAlipay(req)) {
    return {
      ok: false,
      status: 400,
      body: { success: false, code: "TEST_PACK_ALIPAY_ONLY", message: "测试支付只能在中文页面用支付宝付款" },
    };
  }
  if (await hasPaidTestPack(userId)) {
    return {
      ok: false,
      status: 409,
      body: { success: false, code: "TEST_PACK_USED", message: "每个账号只能测试支付一次" },
    };
  }
  return createAlipayCheckout(req, userId, TEST_PACK, 1);
}

/** Checkout for `count` packs on sale, or for the test pack (always one); null when the pack is not sold */
async function createPackCheckout(
  req: Request,
  userId: string,
  packId: string,
  count: number
): Promise<CheckoutResult | null> {
  if (packId === TEST_PACK.id) return createTestPackCheckout(req, userId);
  const pack = CREDIT_PACKS.find((p) => p.id === packId);
  return pack ? createCheckoutForLocale(req, userId, pack, count) : null;
}

async function createCreemCheckout(
  req: Request,
  userId: string,
  pack: CreditPackDef,
  count: number
): Promise<CheckoutResult> {
  const result = await createCreditCheckout(req, userId, pack, count);
  return result.ok ? { ok: true, data: { provider: "creem", ...result.data } } : result;
}

/** The signed-in user's own unpaid credit-pack order, or null */
async function findOwnPendingCreditOrder(userId: string, rawId: string): Promise<Orders | null> {
  const orderId = parseId(rawId);
  if (orderId === null) return null;
  const order = await AppDataSource.getRepository(Orders).findOne({
    where: { id: orderId, buyerId: userId, itemType: "credit_pack" },
  });
  return order && (order.status || "pending") === "pending" ? order : null;
}

/**
 * Hides an unpaid order. Not a hard delete: if the buyer still pays its old checkout page,
 * the webhook grants the credits and marks it paid again.
 */
async function cancelPendingCreditOrder(orderId: number): Promise<void> {
  await AppDataSource.query(
    `UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND status = 'pending'`,
    [orderId]
  );
}

// ─── AUTH: POST /api/credits/creem-checkout — 1st-Party SaaS Code Credits ────
authRouter.post("/credits/creem-checkout", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const packId = typeof req.body?.packId === "string" ? req.body.packId.trim() : "";
    const pack = CREDIT_PACKS.find((p) => p.id === packId);
    if (!pack) {
      return res.status(400).json({ success: false, message: "无效的积分包选项" });
    }

    const result = await createCreditCheckout(req, userId, pack, 1);
    if (!result.ok) return res.status(result.status).json(result.body);
    res.json({ success: true, data: result.data });
  } catch (error) {
    console.error("Error creating Creem SaaS checkout:", error);
    res.status(500).json({ success: false, message: "创建结账会话失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/credits/checkout — Buy a credit pack with the payment method for the locale ─
authRouter.post("/credits/checkout", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const packId = typeof req.body?.packId === "string" ? req.body.packId.trim() : "";
    const count = parsePackCount(req.body?.quantity);
    if (count === null) {
      return res.status(400).json({ success: false, message: `购买份数必须是 1 到 ${MAX_PACKS_PER_ORDER} 的整数` });
    }
    const result = await createPackCheckout(req, userId, packId, count);
    if (!result) {
      return res.status(400).json({ success: false, message: "无效的积分包选项" });
    }
    if (!result.ok) return res.status(result.status).json(result.body);
    res.json({ success: true, data: result.data });
  } catch (error) {
    console.error("Error creating credit checkout:", error);
    res.status(500).json({ success: false, message: "创建支付订单失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/credits/orders/:id/sync — Ask Xunhupay whether an Alipay order was paid ─
// A fallback for a late or lost notify: the QR dialog polls it and the return page calls it once.
authRouter.post("/credits/orders/:id/sync", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const orderId = parseId(req.params.id);
    const order =
      orderId === null
        ? null
        : await AppDataSource.getRepository(Orders).findOne({
            where: { id: orderId, buyerId: userId, itemType: "credit_pack" },
          });
    if (!order) return res.status(404).json({ success: false, message: "订单不存在" });

    let status = order.status || "pending";
    const isAlipay = (order.orderNumber || "").startsWith(ALIPAY_ORDER_PREFIX);
    if (status !== "paid" && isAlipay && getXunhupayConfig().enabled) {
      const remote = await queryXunhupayOrder(order.orderNumber);
      if (remote?.status === "OD") {
        await grantCreditPackOrder(order.id, (packId) => `Alipay ${packId} (${remote.openOrderId})`);
        status = "paid";
      }
    }
    res.json({ success: true, data: { orderId: order.id, status } });
  } catch (error) {
    console.error("Error syncing credit order:", error);
    res.status(500).json({ success: false, message: "查询订单失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/credits/orders/:id/resume — Pay an unpaid credit order again ─
// Opens a fresh checkout for the same pack and number of packs under a new order and hides the old
// one, so paying both the old and the new checkout page still grants credits for each payment.
authRouter.post("/credits/orders/:id/resume", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const order = await findOwnPendingCreditOrder(userId, req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: "订单不存在或已支付" });
    }
    const packId = String(order.itemId);
    const result = await createPackCheckout(req, userId, packId, getOrderPackCount(packId, order.quantity));
    if (!result) {
      return res.status(410).json({ success: false, message: "该积分包已下架，请重新选择积分包" });
    }
    if (!result.ok) return res.status(result.status).json(result.body);
    await cancelPendingCreditOrder(order.id);
    res.json({ success: true, data: result.data });
  } catch (error) {
    console.error("Error resuming Creem checkout:", error);
    res.status(500).json({ success: false, message: "创建结账会话失败，请稍后重试" });
  }
});

// ─── AUTH: DELETE /api/credits/orders/:id — Remove an unpaid credit order from the list ─
authRouter.delete("/credits/orders/:id", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const order = await findOwnPendingCreditOrder(userId, req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: "订单不存在或已支付" });
    }
    await cancelPendingCreditOrder(order.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error cancelling credit order:", error);
    res.status(500).json({ success: false, message: "删除订单失败，请稍后重试" });
  }
});

// ─── Helper: Clone & bind permanent copy to buyer account on permanent redeem ─
async function bindPermanentCopyToBuyer(
  manager: EntityManager,
  sourcePacket: Packet,
  buyerId: string
): Promise<Packet> {
  const packetRepo = manager.getRepository(Packet);
  const dayRepo = manager.getRepository(ItineraryDay);
  const markerRepo = manager.getRepository(Marker);
  const sourceDays = (
    await dayRepo.find({ where: { packetId: sourcePacket.id.toString() }, order: { sortOrder: "ASC" } })
  ).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const sourceDayIds = sourceDays.map((d) => d.id);
  const sourceMarkers =
    sourceDayIds.length > 0
      ? await markerRepo.find({ where: { dayId: In(sourceDayIds) }, order: { sortOrder: "ASC" } })
      : [];

  const boundPacket = await packetRepo.save(
    packetRepo.create({
      name: sourcePacket.name,
      userId: buyerId,
      description: sourcePacket.description,
      cost: "0.00",
      currencyCode: "CNY",
      coverImgUrl: sourcePacket.coverImgUrl,
      isPublic: false,
      shareType: "private",
      shareCode: null,
      shareViews: 0,
    })
  );

  const newDays: ItineraryDay[] = [];
  const newMarkers: Marker[] = [];
  sourceDays.forEach((day, dayIndex) => {
    const newDayId = uuidV4();
    newDays.push(
      dayRepo.create({
        id: newDayId,
        name: day.name,
        dayNumber: (dayIndex + 1).toString(),
        sortOrder: dayIndex,
        description: day.description,
        packetId: boundPacket.id.toString(),
      })
    );
    const dayMarkers = sourceMarkers.filter((m) => String(m.dayId) === String(day.id));
    dayMarkers.forEach((marker, markerIndex) => {
      newMarkers.push(
        markerRepo.create({
          id: uuidV4(),
          title: marker.title,
          description: marker.description,
          type: marker.type,
          lng: marker.lng,
          lat: marker.lat,
          sortOrder: markerIndex,
          dayId: newDayId,
          packetId: boundPacket.id.toString(),
          userId: buyerId,
        })
      );
    });
  });

  if (newDays.length > 0) await dayRepo.save(newDays);
  if (newMarkers.length > 0) await markerRepo.save(newMarkers);

  return boundPacket;
}

export class RedeemError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const SUBSCRIPTION_HOURS = 30 * 24;

async function hasCodeGatedRoute(manager: EntityManager, creatorId: string): Promise<boolean> {
  const packets = await manager.getRepository(Packet).find({ where: { userId: creatorId, isPublic: true } });
  return packets.some(isCodeGatedPacket);
}

const createRedeemOrder = (
  manager: EntityManager,
  order: Pick<Orders, "buyerId" | "sellerId" | "itemId" | "itemType">
) => {
  const orderRepo = manager.getRepository(Orders);
  return orderRepo.save(
    orderRepo.create({
      ...order,
      orderNumber: `RDM-${Date.now()}-${crypto.randomInt(100, 999)}`,
      quantity: 1,
      totalPrice: "0.00",
      status: "paid",
    })
  );
};

export interface RedeemOutcome {
  passType: PassType;
  /** null when a subscription was redeemed away from a route page */
  packet: Packet | null;
  creatorId: string;
  accessExpiresAt: Date | null;
  boundPacket: Packet | null;
}

async function redeemSubscription(
  manager: EntityManager,
  userId: string,
  codeRow: { id: number; creatorId: string },
  expectedPacketId?: number | null
): Promise<RedeemOutcome> {
  const { creatorId } = codeRow;
  const packet = expectedPacketId
    ? await manager.getRepository(Packet).findOne({ where: { id: expectedPacketId } })
    : null;
  // Entered on another creator's route: the reader would get nothing for that route
  if (expectedPacketId && packet?.userId !== creatorId) {
    throw new RedeemError(400, "INVALID_CODE", "兑换码无效或已被使用，请核对后重试");
  }
  if (creatorId === userId) {
    throw new RedeemError(409, "OWN_ROUTE", "这是你自己的阅读订阅码，该兑换码未被消耗");
  }
  if (!(await hasCodeGatedRoute(manager, creatorId))) {
    throw new RedeemError(409, "CREATOR_EMPTY", "该创作者目前没有需要解锁的路线，该兑换码未被消耗");
  }

  await manager.query(`UPDATE guide_redeem_codes SET used_by = $1, used_at = NOW() WHERE id = $2`, [
    userId,
    codeRow.id,
  ]);
  // One statement, so two codes redeemed at once both count. Hours instead of days: not affected by DST
  const [subscription] = await manager.query(
    `INSERT INTO creator_subscriptions AS s (user_id, creator_id, started_at, expires_at)
     VALUES ($1, $2, NOW(), NOW() + make_interval(hours => $3::int))
     ON CONFLICT (user_id, creator_id) DO UPDATE SET
       started_at = CASE WHEN s.expires_at > NOW() THEN s.started_at ELSE NOW() END,
       expires_at = GREATEST(s.expires_at, NOW()) + make_interval(hours => $3::int)
     RETURNING expires_at AS "expiresAt"`,
    [userId, creatorId, SUBSCRIPTION_HOURS]
  );
  await createRedeemOrder(manager, {
    buyerId: userId,
    sellerId: creatorId,
    itemId: getCreatorPublicId(creatorId),
    itemType: "creator_subscription",
  });

  return {
    passType: "creator_month",
    packet,
    creatorId,
    accessExpiresAt: new Date(subscription.expiresAt),
    boundPacket: null,
  };
}

// Burn the code, grant access and bind the buyer's copy atomically:
// any failure rolls everything back, so a code is never lost without access being granted.
export async function redeemCode(
  userId: string,
  code: string,
  expectedPacketId?: number | null,
  /** Runs inside the same transaction, so whatever it records rolls back with the redemption */
  onRedeemed?: (manager: EntityManager, outcome: RedeemOutcome) => Promise<void>
): Promise<RedeemOutcome> {
  return AppDataSource.transaction(async (manager) => {
    const outcome = await redeemInTransaction(manager, userId, code, expectedPacketId);
    if (onRedeemed) await onRedeemed(manager, outcome);
    return outcome;
  });
}

async function redeemInTransaction(
  manager: EntityManager,
  userId: string,
  code: string,
  expectedPacketId?: number | null
): Promise<RedeemOutcome> {
  const [codeRow] = await manager.query(
    `SELECT id, packet_id AS "packetId", creator_id AS "creatorId", pass_type AS "passType", used_by AS "usedBy"
     FROM guide_redeem_codes
     WHERE code = $1
     FOR UPDATE`,
    [code]
  );
  if (codeRow?.passType === "creator_month" && !codeRow.usedBy) {
    return redeemSubscription(manager, userId, codeRow, expectedPacketId);
  }
  const packetId = Number(codeRow?.packetId);
  if (!codeRow || codeRow.usedBy || (expectedPacketId && packetId !== expectedPacketId)) {
    throw new RedeemError(400, "INVALID_CODE", "兑换码无效或已被使用，请核对后重试");
  }
  const passType: PassType =
    codeRow.passType === "7day" || codeRow.passType === "1day" ? codeRow.passType : "permanent";
  const passDuration = ROUTE_PASS_DURATION_MS[passType] ?? null;

  const packet = await manager.getRepository(Packet).findOne({ where: { id: packetId } });
  if (!packet) {
    throw new RedeemError(404, "ROUTE_NOT_FOUND", "该兑换码对应的路线不存在");
  }
  if (isAdminDisabled(packet)) {
    throw new RedeemError(403, "ROUTE_DISABLED", "该路线已被官方停用，兑换码未被消耗");
  }
  if (packet.userId === userId) {
    throw new RedeemError(409, "OWN_ROUTE", "这是你自己创作的路线，无需兑换，该兑换码未被消耗");
  }

  // Serialize redemptions of the same route by the same user (two different codes at once)
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`redeem:${userId}:${packetId}`]);

  const purchaseRepo = manager.getRepository(PacketPurchase);
  const existing = await purchaseRepo.findOne({
    where: { userId, itemId: packetId.toString(), itemType: "packet" },
  });
  const hasActivePass = isPurchaseActive(existing);
  if (hasActivePass && !existing!.accessExpiresAt) {
    throw new RedeemError(409, "ALREADY_UNLOCKED", "你已永久解锁该路线，该兑换码未被消耗");
  }

  // Counted from when the reader redeems, not when the code was made.
  // A second timed code extends the remaining time instead of overwriting it
  let accessExpiresAt: Date | null = null;
  if (passDuration) {
    const start =
      hasActivePass && existing!.accessExpiresAt
        ? new Date(existing!.accessExpiresAt).getTime()
        : Date.now();
    accessExpiresAt = new Date(start + passDuration);

    // The pass would run out unnoticed inside a longer subscription
    const [subscription] = await manager.query(
      `SELECT 1 FROM creator_subscriptions WHERE user_id = $1 AND creator_id = $2 AND expires_at >= $3`,
      [userId, packet.userId, accessExpiresAt]
    );
    if (packet.isPublic && subscription) {
      throw new RedeemError(409, "ALREADY_SUBSCRIBED", "你的阅读订阅已包含该路线，该兑换码未被消耗");
    }
  }

  await manager.query(`UPDATE guide_redeem_codes SET used_by = $1, used_at = NOW() WHERE id = $2`, [
    userId,
    codeRow.id,
  ]);

  const order = await createRedeemOrder(manager, {
    buyerId: userId,
    sellerId: packet.userId,
    itemId: packetId.toString(),
    itemType: "packet",
  });

  const purchase =
    existing || purchaseRepo.create({ userId, itemId: packetId.toString(), itemType: "packet" });
  purchase.orderId = order.id;
  purchase.acquiredAt = new Date();
  purchase.accessExpiresAt = accessExpiresAt;
  purchase.revoked = false;
  await purchaseRepo.save(purchase);

  const boundPacket =
    passType === "permanent" ? await bindPermanentCopyToBuyer(manager, packet, userId) : null;

  return { packet, creatorId: packet.userId, passType, accessExpiresAt, boundPacket };
}

// ─── Core Redeem Handler (used by /api/redeem, /api/marketplace/redeem-code, /api/marketplace/:id/redeem) ─
async function handleRedeemCode(req: Request, res: Response, expectedPacketId?: number | null) {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const rawCode = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";

    if (!userId) return res.status(401).json({ success: false, message: "请先登录后再兑换" });
    if (!rawCode) {
      return res.status(400).json({ success: false, message: "请输入有效的兑换码" });
    }

    const { packet, creatorId, passType, accessExpiresAt, boundPacket } = await redeemCode(
      userId,
      rawCode,
      expectedPacketId
    );
    const creator = (await loadCreatorRefs([creatorId])).get(creatorId) || null;

    if (packet && boundPacket) {
      await recordCloneLog({
        userId,
        sourcePacketId: packet.id,
        sourcePacketName: packet.name || "",
        clonedPacketId: boundPacket.id,
        clonedPacketName: boundPacket.name || "",
        sourceType: "redeem",
      });
    }

    res.json({
      success: true,
      data: {
        unlocked: true,
        packetId: packet?.id ?? null,
        boundPacketId: boundPacket?.id ?? null,
        guideName: passType === "creator_month" ? creator?.name || "" : packet?.name || "",
        creator,
        passType,
        accessExpiresAt: accessExpiresAt ? accessExpiresAt.toISOString() : null,
      },
      message:
        passType === "creator_month"
          ? "兑换成功！30 天内可查看该创作者的全部公开路线"
          : passType === "7day"
          ? `兑换成功！已开启「${packet?.name}」7 天查看与导航权限`
          : passType === "1day"
          ? `兑换成功！已开启「${packet?.name}」24 小时访问权限`
          : `兑换成功！已永久绑定「${packet?.name}」至你的账号`,
    });
  } catch (error) {
    if (error instanceof RedeemError) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    console.error("Error redeeming code:", error);
    res.status(500).json({ success: false, message: "兑换失败，请稍后重试" });
  }
}

authRouter.post("/redeem", (req: Request, res: Response) => handleRedeemCode(req, res));
authRouter.post("/marketplace/redeem-code", (req: Request, res: Response) =>
  handleRedeemCode(req, res)
);
authRouter.post("/marketplace/:id/redeem", (req: Request, res: Response) => {
  const packetId = parseId(req.params.id);
  if (packetId === null) {
    return res.status(400).json({ success: false, message: "Invalid route ID" });
  }
  return handleRedeemCode(req, res, packetId);
});

// ─── AUTH: POST /api/marketplace/:id/reviews — Submit a review ────────────────
authRouter.post("/marketplace/:id/reviews", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid route ID" });

    const rating = Math.min(5, Math.max(1, parseInt(String(req.body?.rating || 5), 10) || 5));
    const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : "";
    const userName =
      (typeof req.body?.userName === "string" && req.body.userName.trim()) ||
      req.user?.name ||
      req.user?.nickname ||
      "旅行者";

    if (!comment || comment.length < 2) {
      return res.status(400).json({ success: false, message: "评价内容不能少于 2 个字" });
    }
    if (comment.length > 500) {
      return res.status(400).json({ success: false, message: "评价内容不能超过 500 字" });
    }

    const packet = await AppDataSource.getRepository(Packet).findOne({ where: { id: packetId } });
    const purchase = await AppDataSource.getRepository(PacketPurchase).findOne({
      where: { userId, itemId: packetId.toString(), itemType: "packet" },
    });
    if (!packet || (!packet.isPublic && !purchase) || isAdminDisabled(packet)) {
      return res.status(404).json({ success: false, message: "Route not found" });
    }
    // Expired passes may still review: the traveler did use the route
    const hadPass =
      (purchase && !purchase.revoked) || (await loadSubscriptions(userId)).has(packet.userId);
    if (isCodeGatedPacket(packet) && !hadPass) {
      return res
        .status(403)
        .json({ success: false, code: "REDEEM_REQUIRED", message: "兑换该路线后才能发表评价" });
    }

    const inserted = await AppDataSource.query(
      `INSERT INTO guide_reviews (packet_id, user_id, user_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, packet_id AS "packetId", user_id AS "userId", user_name AS "userName", rating, comment, created_at AS "createdAt"`,
      [packetId, userId, userName.slice(0, 60), rating, comment]
    );

    res.status(201).json({ success: true, data: inserted[0], message: "评价发布成功" });
  } catch (error) {
    console.error("Error posting review:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.delete("/marketplace/:id/reviews/:reviewId", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const reviewId = parseId(req.params.reviewId);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (reviewId === null) return res.status(400).json({ success: false, message: "Invalid review ID" });

    await AppDataSource.query(`DELETE FROM guide_reviews WHERE id = $1 AND user_id = $2`, [
      reviewId,
      userId,
    ]);
    res.json({ success: true, message: "Review deleted" });
  } catch (error) {
    console.error("Error deleting review:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: Code Studio Dashboard (1st-Party SaaS Credits & Code Minting) ─────
authRouter.get("/creator/dashboard", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);

    const myPackets = await packetRepo.find({
      where: { userId },
      order: { updatedAt: "DESC" },
    });
    const packetIds = myPackets.map((p) => p.id.toString());
    const packetNumIds = myPackets.map((p) => p.id);

    const [
      credits,
      profileRows,
      favs,
      purchases,
      reviewStats,
      codeStats,
      packetContacts,
      [subscriptionStats],
    ] = await Promise.all([
        ensureUserCreditAccount(userId),
        AppDataSource.query(
          `SELECT display_name AS "displayName", bio, contact_info AS "contactInfo"
           FROM creator_profiles WHERE user_id = $1 LIMIT 1`,
          [userId]
        ),
        packetIds.length > 0 ? favRepo.find({ where: { packetId: In(packetIds) } }) : Promise.resolve([]),
        packetIds.length > 0
          ? purchaseRepo.find({ where: { itemId: In(packetIds), itemType: "packet" } })
          : Promise.resolve([]),
        packetNumIds.length > 0
          ? AppDataSource.query(
              `SELECT packet_id AS "packetId", COUNT(*)::int AS "reviewCount", COALESCE(AVG(rating), 0)::float AS "avgRating"
               FROM guide_reviews WHERE packet_id = ANY($1::int[]) GROUP BY packet_id`,
              [packetNumIds]
            )
          : Promise.resolve([]),
        packetNumIds.length > 0
          ? AppDataSource.query(
              `SELECT packet_id AS "packetId",
                      COUNT(*) FILTER (WHERE used_by IS NULL)::int AS "unusedCodes",
                      COUNT(*) FILTER (WHERE used_by IS NULL AND pass_type IN ('7day', '1day'))::int AS "unusedDayCodes",
                      COUNT(*) FILTER (WHERE used_by IS NULL AND pass_type NOT IN ('7day', '1day'))::int AS "unusedPermCodes",
                      COUNT(*) FILTER (WHERE used_by IS NOT NULL)::int AS "usedCodes",
                      COUNT(DISTINCT used_by)::int AS "redeemers"
               FROM guide_redeem_codes WHERE packet_id = ANY($1::int[]) GROUP BY packet_id`,
              [packetNumIds]
            )
          : Promise.resolve([]),
        packetNumIds.length > 0
          ? AppDataSource.query(
              `SELECT packet_id AS "packetId", contact_info AS "contactInfo"
               FROM packet_contacts WHERE packet_id = ANY($1::int[])`,
              [packetNumIds]
            )
          : Promise.resolve([]),
        AppDataSource.query(
          `SELECT COUNT(*) FILTER (WHERE used_by IS NULL)::int AS "unusedCodes",
                  COUNT(*) FILTER (WHERE used_by IS NOT NULL)::int AS "usedCodes",
                  (SELECT COUNT(*)::int FROM creator_subscriptions
                   WHERE creator_id = $1 AND expires_at > NOW()) AS "activeSubscribers"
           FROM guide_redeem_codes
           WHERE creator_id = $1 AND pass_type = 'creator_month'`,
          [userId]
        ),
      ]);

    const favMap = new Map<string, number>();
    favs.forEach((f) => {
      const k = String(f.packetId);
      favMap.set(k, (favMap.get(k) || 0) + 1);
    });

    const redeemedMap = new Map<string, number>();
    purchases.forEach((p) => {
      if (!p.revoked) {
        const k = String(p.itemId);
        redeemedMap.set(k, (redeemedMap.get(k) || 0) + 1);
      }
    });

    const reviewMap = new Map<number, { reviewCount: number; avgRating: number }>();
    reviewStats.forEach((r: any) =>
      reviewMap.set(Number(r.packetId), {
        reviewCount: Number(r.reviewCount) || 0,
        avgRating: Number(Number(r.avgRating || 0).toFixed(1)),
      })
    );

    const codeMap = new Map<
      number,
      { unusedCodes: number; unusedDayCodes: number; unusedPermCodes: number; usedCodes: number; redeemers: number }
    >();
    codeStats.forEach((c: any) =>
      codeMap.set(Number(c.packetId), {
        unusedCodes: Number(c.unusedCodes) || 0,
        unusedDayCodes: Number(c.unusedDayCodes) || 0,
        unusedPermCodes: Number(c.unusedPermCodes) || 0,
        usedCodes: Number(c.usedCodes) || 0,
        redeemers: Number(c.redeemers) || 0,
      })
    );

    const contactMap = new Map<number, string>();
    packetContacts.forEach((r: any) => contactMap.set(Number(r.packetId), String(r.contactInfo || "")));

    let totalViews = 0;
    let totalRedeemed = 0;
    let totalUnusedCodes = 0;
    let totalUsedCodes = 0;
    let totalReviews = 0;
    let weightedRating = 0;

    const guides = myPackets.map((p) => {
      const pidStr = p.id.toString();
      const views = p.shareViews || 0;
      const favoritesCount = favMap.get(pidStr) || 0;
      const rev = reviewMap.get(p.id) || { reviewCount: 0, avgRating: 0 };
      const codes = codeMap.get(p.id) || {
        unusedCodes: 0,
        unusedDayCodes: 0,
        unusedPermCodes: 0,
        usedCodes: 0,
        redeemers: 0,
      };
      const redeemedCount = Math.max(redeemedMap.get(pidStr) || 0, codes.redeemers);
      const isCodeGated = isCodeGatedPacket(p);

      totalViews += views;
      totalRedeemed += redeemedCount;
      totalUnusedCodes += codes.unusedCodes;
      totalUsedCodes += codes.usedCodes;
      totalReviews += rev.reviewCount;
      weightedRating += rev.avgRating * rev.reviewCount;

      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        isPublic: Boolean(p.isPublic),
        isCodeGated,
        shareType: p.shareType || "private",
        shareModeChangedAt: p.shareModeChangedAt ?? null,
        creatorContact: contactMap.get(p.id) || "",
        views,
        favoritesCount,
        redeemedCount,
        avgRating: rev.avgRating,
        reviewCount: rev.reviewCount,
        unusedCodes: codes.unusedCodes,
        unusedDayCodes: codes.unusedDayCodes,
        unusedPermCodes: codes.unusedPermCodes,
        usedCodes: codes.usedCodes,
        updatedAt: p.updatedAt,
      };
    });

    const profile = profileRows[0] || {
      displayName: req.user?.name || req.user?.nickname || "",
      bio: "",
      contactInfo: "",
    };

    res.json({
      success: true,
      data: {
        creatorId: getCreatorPublicId(userId),
        profile,
        subscription: subscriptionStats,
        balance: credits.balance,
        codeCosts: CODE_CREDIT_COST,
        mintablePassTypes: MINTABLE_PASS_TYPES,
        summary: {
          totalGuides: guides.length,
          codeGatedGuides: guides.filter((g) => g.isCodeGated).length,
          totalViews,
          totalRedeemed,
          totalUnusedCodes,
          totalUsedCodes,
          avgRating: totalReviews > 0 ? Number((weightedRating / totalReviews).toFixed(1)) : 0,
          totalReviews,
        },
        guides,
      },
    });
  } catch (error) {
    console.error("Error fetching code studio dashboard:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.get("/creator/profile", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const [profile] = await AppDataSource.query(
      `SELECT display_name AS "displayName", bio, contact_info AS "contactInfo"
       FROM creator_profiles WHERE user_id = $1 LIMIT 1`,
      [userId]
    );
    res.json({ success: true, data: profile || { displayName: "", bio: "", contactInfo: "" } });
  } catch (error) {
    console.error("Error fetching creator profile:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.put("/creator/profile", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const { displayName, bio, contactInfo } = req.body as Record<string, string>;

    await AppDataSource.query(
      `INSERT INTO creator_profiles (user_id, display_name, bio, contact_info, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         bio = EXCLUDED.bio,
         contact_info = EXCLUDED.contact_info,
         updated_at = NOW()`,
      [
        userId,
        (displayName || "").trim().slice(0, 80),
        (bio || "").trim().slice(0, 400),
        sanitizeContact(contactInfo),
      ]
    );

    res.json({ success: true, message: "创作者资料与联系方式已保存" });
  } catch (error) {
    console.error("Error saving creator profile:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

const PASS_NAMES: Record<PassType, string> = {
  "7day": "7 天权限",
  "1day": "1 日码",
  permanent: "永久卡",
  creator_month: "阅读订阅码",
};

class InsufficientCreditsError extends Error {
  constructor(public required: number, public available: number) {
    super(`积分不足（需 ${required} 积分，当前剩余 ${available} 积分），请先购买积分`);
  }
}

// Spend the credits and create the codes in one transaction, so neither happens without the other
async function mintCodes(params: {
  userId: string;
  passType: PassType;
  /** null for subscription codes, which belong to the creator */
  packet: Packet | null;
  count: number;
  note: string;
}) {
  const { userId, passType, packet, count, note } = params;
  const cost = count * CODE_CREDIT_COST[passType];
  await ensureUserCreditAccount(userId);

  const codes = await AppDataSource.transaction(async (manager) => {
    const [account] = await manager.query(
      `SELECT day_credits AS "balance" FROM user_code_credits WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    const balance = Number(account?.balance || 0);
    if (balance < cost) throw new InsufficientCreditsError(cost, balance);

    await manager.query(
      `UPDATE user_code_credits SET day_credits = day_credits - $1, updated_at = NOW() WHERE user_id = $2`,
      [cost, userId]
    );

    // Insert in one statement per round; collisions are skipped and topped up in the next round
    const created: any[] = [];
    for (let round = 0; created.length < count && round < 5; round += 1) {
      const batch = new Set<string>();
      while (batch.size < count - created.length) batch.add(generateRedeemCode());
      const rows = await manager.query(
        `INSERT INTO guide_redeem_codes (code, packet_id, creator_id, pass_type, note)
         SELECT minted.code, $2::int, $3::text, $4::text, $5::text
         FROM unnest($1::text[]) AS minted(code)
         ON CONFLICT (code) DO NOTHING
         RETURNING id, code, pass_type AS "passType", note, created_at AS "createdAt"`,
        [Array.from(batch), packet?.id ?? null, userId, passType, note || null]
      );
      created.push(...rows);
    }
    if (created.length !== count) {
      throw new Error(`Only generated ${created.length}/${count} unique codes`);
    }

    await manager.query(
      `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, packet_id, note)
       VALUES ($1, $2, $3, 'batch_code_mint', $4, $5)`,
      [
        userId,
        passType,
        -cost,
        packet?.id ?? null,
        `${packet ? (packet.name || "").slice(0, 40) : PASS_NAMES[passType]} ×${created.length}`,
      ]
    );

    // Ensure route is marked Code-Gated so recipients can unlock cleanly
    if (packet && packet.shareType !== "code_gated") {
      await manager.query(
        `UPDATE packet SET share_type = 'code_gated', is_public = true, cost = '0.00' WHERE id = $1`,
        [packet.id]
      );
    }
    return created;
  });

  return { codes, cost };
}

/** Permanent codes and subscription codes are no longer made; only the 7-day pass is */
function sendPassTypeRetired(res: Response) {
  res.status(410).json({
    success: false,
    code: "PASS_TYPE_RETIRED",
    message: "该类型已下架，目前只能开通 7 天私密访问权限",
  });
}

async function handleMintCodes(req: Request, res: Response, passType: PassType, packet: Packet | null) {
  const count = Math.min(200, Math.max(1, parseInt(String(req.body?.count || 10), 10) || 10));
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 100) : "";
  try {
    const { codes, cost } = await mintCodes({ userId: req.user!.sub!, passType, packet, count, note });
    res.status(201).json({
      success: true,
      data: codes,
      message: `已使用 ${cost} 积分，生成 ${codes.length} 个${PASS_NAMES[passType]}`,
    });
  } catch (error) {
    if (!(error instanceof InsufficientCreditsError)) throw error;
    res.status(402).json({
      success: false,
      code: "INSUFFICIENT_CREDITS",
      passType,
      required: error.required,
      available: error.available,
      message: error.message,
    });
  }
}

// ─── AUTH: Batch generate 1-200 codes; the code type sets how many credits each one uses ──
authRouter.post("/creator/guides/:id/codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid route ID" });

    const packet = await AppDataSource.getRepository(Packet).findOne({ where: { id: packetId, userId } });
    if (!packet) return res.status(404).json({ success: false, message: "Route not found or access denied" });
    if (isAdminDisabled(packet)) {
      return res
        .status(403)
        .json({ success: false, code: "ROUTE_DISABLED", message: "该路线已被官方停用，请联系客服" });
    }

    // Older clients still send "1day"; it now makes the 7-day pass that replaced it
    const requested = req.body?.passType === "1day" ? "7day" : req.body?.passType;
    if (!MINTABLE_PASS_TYPES.includes(requested)) return sendPassTypeRetired(res);
    await handleMintCodes(req, res, requested, packet);
  } catch (error) {
    console.error("Error generating redeem codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// Subscription codes: 30 days of access to all of this creator's public routes
authRouter.post("/creator/subscription-codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    // Retired: codes made before still work, but no new ones are made
    sendPassTypeRetired(res);
  } catch (error) {
    console.error("Error generating subscription codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.get("/creator/subscription-codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const rows = await AppDataSource.query(
      `SELECT id, code, pass_type AS "passType", used_by AS "usedBy", used_at AS "usedAt", note, created_at AS "createdAt"
       FROM guide_redeem_codes
       WHERE creator_id = $1 AND pass_type = 'creator_month'
       ORDER BY created_at DESC, id DESC
       LIMIT 5000`,
      [userId]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("Error listing subscription codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// List redeem codes for a route
authRouter.get("/creator/guides/:id/codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid route ID" });

    const rows = await AppDataSource.query(
      `SELECT id, code, pass_type AS "passType", used_by AS "usedBy", used_at AS "usedAt", note, created_at AS "createdAt"
       FROM guide_redeem_codes
       WHERE packet_id = $1 AND creator_id = $2
       ORDER BY created_at DESC, id DESC
       LIMIT 5000`,
      [packetId, userId]
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("Error listing redeem codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export async function recordCloneLog(params: {
  userId: string;
  sourcePacketId: number;
  sourcePacketName: string;
  clonedPacketId: number;
  clonedPacketName: string;
  sourceType: "marketplace" | "shared" | "showcase" | "redeem";
}): Promise<void> {
  try {
    await ensureCreatorTables();
    await AppDataSource.query(
      `INSERT INTO guide_clone_logs (user_id, source_packet_id, source_packet_name, cloned_packet_id, cloned_packet_name, source_type)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        params.userId,
        params.sourcePacketId,
        params.sourcePacketName.slice(0, 200),
        params.clonedPacketId,
        params.clonedPacketName.slice(0, 200),
        params.sourceType,
      ]
    );
  } catch (err) {
    console.warn("[CloneLog] Failed to record clone log:", err);
  }
}

// ─── AUTH: GET /api/me/activity — Personal credit orders, redeemed routes, favorites, clones
authRouter.get("/me/activity", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const orderRepo = AppDataSource.getRepository(Orders);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);
    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const packetRepo = AppDataSource.getRepository(Packet);

    const { cnyToUsdRate } = getCreemConfig();

    const [orders, purchases, favorites, myPacketsCount, cloneLogs] = await Promise.all([
      // Cancelled orders were removed from the list by the buyer
      orderRepo.find({
        where: [
          { buyerId: userId, status: Not("cancelled") },
          { buyerId: userId, status: IsNull() },
        ],
        order: { createdAt: "DESC" },
        take: 50,
      }),
      purchaseRepo.find({
        where: { userId, itemType: "packet", revoked: false },
        order: { acquiredAt: "DESC" },
        take: 50,
      }),
      favRepo.find({ where: { userId }, order: { createdAt: "DESC" }, take: 50 }),
      packetRepo.count({ where: { userId } }),
      AppDataSource.query(
        `SELECT id,
                source_packet_id AS "sourcePacketId",
                source_packet_name AS "sourcePacketName",
                cloned_packet_id AS "clonedPacketId",
                cloned_packet_name AS "clonedPacketName",
                source_type AS "sourceType",
                created_at AS "createdAt"
         FROM guide_clone_logs
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [userId]
      ),
    ]);

    const referencedIds = Array.from(
      new Set<number>([
        ...orders
          .filter((o) => o.itemType === "packet")
          .map((o) => Number(o.itemId))
          .filter((n) => Number.isInteger(n) && n > 0),
        ...purchases.map((p) => Number(p.itemId)).filter((n) => Number.isInteger(n) && n > 0),
        ...favorites.map((f) => Number(f.packetId)).filter((n) => Number.isInteger(n) && n > 0),
      ])
    );

    const packets =
      referencedIds.length > 0 ? await packetRepo.find({ where: { id: In(referencedIds) } }) : [];
    const packetMap = new Map<string, Packet>();
    packets.forEach((p) => packetMap.set(String(p.id), p));
    const creators = await loadCreatorRefs(
      orders.filter((o) => o.itemType === "creator_subscription").map((o) => o.sellerId)
    );

    res.json({
      success: true,
      data: {
        summary: {
          ordersCount: orders.length,
          purchasedCount: purchases.length,
          favoritesCount: favorites.length,
          clonesCount: cloneLogs.length,
          myPlansCount: myPacketsCount,
        },
        orders: orders.map((o) => {
          const isCreditOrder = o.itemType === "credit_pack";
          const totalPrice = Number(parseFloat(o.totalPrice || "0").toFixed(2));
          const isSubscription = o.itemType === "creator_subscription";
          const isRoute = !isCreditOrder && !isSubscription;
          const pkt = isRoute ? packetMap.get(String(o.itemId)) : null;
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            packetId: isRoute ? Number(o.itemId) || null : null,
            subscribedCreator: isSubscription ? creators.get(o.sellerId) || null : null,
            guideName: isCreditOrder
              ? `${getOrderCredits(String(o.itemId), o.quantity) ?? o.quantity} 积分`
              : isSubscription
              ? PASS_NAMES.creator_month
              : pkt?.name || `路线 #${o.itemId}`,
            credits: isCreditOrder ? getOrderCredits(String(o.itemId), o.quantity) ?? o.quantity : null,
            isPublic: Boolean(pkt?.isPublic),
            totalPrice,
            totalPriceUsd: getOrderPriceUsd(o.itemType, String(o.itemId), o.quantity, totalPrice, cnyToUsdRate),
            status: o.status || "pending",
            channel: o.orderNumber?.startsWith("CRD-")
              ? "creem"
              : o.orderNumber?.startsWith(ALIPAY_ORDER_PREFIX)
              ? "alipay"
              : o.orderNumber?.startsWith("RDM-")
              ? "redeem"
              : "online",
            createdAt: o.createdAt,
          };
        }),
        purchasedGuides: purchases.map((p) => {
          const pkt = packetMap.get(String(p.itemId));
          return {
            id: Number(p.itemId),
            name: pkt?.name || `路线 #${p.itemId}`,
            description: pkt?.description || "",
            isPublic: Boolean(pkt?.isPublic),
            acquiredAt: p.acquiredAt,
            accessExpiresAt: p.accessExpiresAt ? new Date(p.accessExpiresAt).toISOString() : null,
          };
        }),
        favoriteGuides: favorites.map((f) => {
          const pkt = packetMap.get(String(f.packetId));
          return {
            id: Number(f.packetId),
            name: pkt?.name || `路线 #${f.packetId}`,
            description: pkt?.description || "",
            isPublic: Boolean(pkt?.isPublic),
            favoritedAt: f.createdAt,
          };
        }),
        cloneLogs,
      },
    });
  } catch (error) {
    console.error("Error fetching user activity:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: Quick Markers (GPS Field Quick-Pin Collection) ─────────────────────
authRouter.get("/quick-markers", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const rows = await AppDataSource.query(
      `SELECT id,
              title,
              description,
              type,
              lng,
              lat,
              address,
              created_at AS "createdAt",
              updated_at AS "updatedAt"
       FROM quick_markers
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 200`,
      [userId]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("Error listing quick markers:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.post("/quick-markers", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 150) : "";
    const description = typeof req.body?.description === "string" ? req.body.description : "";
    const type = typeof req.body?.type === "string" && req.body.type.trim() ? req.body.type.trim().slice(0, 40) : "studio";
    const lngNum = parseFloat(String(req.body?.lng ?? ""));
    const latNum = parseFloat(String(req.body?.lat ?? ""));
    const address = typeof req.body?.address === "string" ? req.body.address.trim().slice(0, 240) : "";

    if (!title) return res.status(400).json({ success: false, message: "请输入地点名称" });
    if (Number.isNaN(lngNum) || Number.isNaN(latNum)) {
      return res.status(400).json({ success: false, message: "无效的 GPS 坐标" });
    }

    const rows = await AppDataSource.query(
      `INSERT INTO quick_markers (user_id, title, description, type, lng, lat, address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, description, type, lng, lat, address, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [userId, title, description, type, lngNum.toFixed(6), latNum.toFixed(6), address || null]
    );

    res.status(201).json({ success: true, data: rows[0], message: "快捷标记已保存" });
  } catch (error) {
    console.error("Error creating quick marker:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.put("/quick-markers/:id", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const id = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (id === null) return res.status(400).json({ success: false, message: "Invalid quick marker ID" });

    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 150) : "";
    const description = typeof req.body?.description === "string" ? req.body.description : "";
    const type = typeof req.body?.type === "string" && req.body.type.trim() ? req.body.type.trim().slice(0, 40) : "studio";
    if (!title) return res.status(400).json({ success: false, message: "请输入地点名称" });

    // TypeORM resolves UPDATE ... RETURNING to [rows, affectedCount] on PostgreSQL
    const [rows] = await AppDataSource.query(
      `UPDATE quick_markers
       SET title = $1, description = $2, type = $3, updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING id, title, description, type, lng, lat, address, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [title, description, type, id, userId]
    );
    if (!rows[0]) return res.status(404).json({ success: false, message: "标记不存在或无权修改" });
    res.json({ success: true, data: rows[0], message: "快捷标记已更新" });
  } catch (error) {
    console.error("Error updating quick marker:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.delete("/quick-markers/:id", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const id = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (id === null) return res.status(400).json({ success: false, message: "Invalid quick marker ID" });

    await AppDataSource.query(`DELETE FROM quick_markers WHERE id = $1 AND user_id = $2`, [id, userId]);
    res.json({ success: true, message: "快捷标记已删除" });
  } catch (error) {
    console.error("Error deleting quick marker:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export { publicRouter as creatorPublicRouter, authRouter as creatorAuthRouter };
