import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import * as crypto from "crypto";
import { AppDataSource } from "../lib/data-source";
import { Packet } from "../lib/entities/Packet";
import { ItineraryDay } from "../lib/entities/ItineraryDay";
import { Marker } from "../lib/entities/Marker";
import { PacketFavorites } from "../lib/entities/PacketFavorites";
import { PacketPurchase } from "../lib/entities/PacketPurchase";
import { Orders } from "../lib/entities/Orders";
import { In } from "typeorm";
import { v4 as uuidV4 } from "uuid";

const publicRouter: ExpressRouter = Router();
const authRouter: ExpressRouter = Router();

export type PassType = "1day" | "permanent";

export interface CreditPackDef {
  id: string;
  passType: PassType;
  credits: number;
  priceCny: number;
  titleZh: string;
  titleEn: string;
  badgeZh: string;
  badgeEn: string;
  envProductKey: string;
}

const CREDIT_PACKS: CreditPackDef[] = [
  {
    id: "day_1",
    passType: "1day",
    credits: 1,
    priceCny: 5.0,
    titleZh: "1 点 · 1日分享码额度",
    titleEn: "1 Credit · 1-Day Pass Code",
    badgeZh: "体验",
    badgeEn: "Single",
    envProductKey: "CREEM_PRODUCT_DAY_1",
  },
  {
    id: "day_10",
    passType: "1day",
    credits: 10,
    priceCny: 50.0,
    titleZh: "10 点 · 1日分享码额度包",
    titleEn: "10 Credits · 1-Day Pass Pack",
    badgeZh: "常用",
    badgeEn: "Popular",
    envProductKey: "CREEM_PRODUCT_DAY_10",
  },
  {
    id: "day_50",
    passType: "1day",
    credits: 50,
    priceCny: 250.0,
    titleZh: "50 点 · 1日分享码批量包",
    titleEn: "50 Credits · 1-Day Volume Pack",
    badgeZh: "批量",
    badgeEn: "Volume",
    envProductKey: "CREEM_PRODUCT_DAY_50",
  },
  {
    id: "perm_1",
    passType: "permanent",
    credits: 1,
    priceCny: 29.9,
    titleZh: "1 点 · 永久解锁卡额度",
    titleEn: "1 Credit · Permanent Pass Code",
    badgeZh: "单张",
    badgeEn: "Single",
    envProductKey: "CREEM_PRODUCT_PERM_1",
  },
  {
    id: "perm_5",
    passType: "permanent",
    credits: 5,
    priceCny: 149.5,
    titleZh: "5 点 · 永久解锁卡额度包",
    titleEn: "5 Credits · Permanent Pass Pack",
    badgeZh: "推荐",
    badgeEn: "Best Value",
    envProductKey: "CREEM_PRODUCT_PERM_5",
  },
  {
    id: "perm_20",
    passType: "permanent",
    credits: 20,
    priceCny: 598.0,
    titleZh: "20 点 · 永久解锁卡批量包",
    titleEn: "20 Credits · Permanent Studio Pack",
    badgeZh: "工作室",
    badgeEn: "Studio",
    envProductKey: "CREEM_PRODUCT_PERM_20",
  },
];

function getCreemConfig() {
  const apiKey = (process.env.CREEM_API_KEY || "").trim();
  const isTest = apiKey.startsWith("creem_test_");
  const baseUrl = (
    process.env.CREEM_API_BASE_URL ||
    (isTest ? "https://test-api.creem.io/v1" : "https://api.creem.io/v1")
  ).replace(/\/$/, "");
  const webhookSecret = (process.env.CREEM_WEBHOOK_SECRET || "").trim();
  const cnyToUsdRate = parseFloat(process.env.CNY_TO_USD_RATE || "7.2") || 7.2;
  return {
    enabled: Boolean(apiKey),
    apiKey,
    baseUrl,
    mode: isTest ? "test" : "live",
    webhookSecret,
    cnyToUsdRate,
  };
}

function cnyToUsdCents(cny: number, rate: number): number {
  const usd = cny / (rate > 0 ? rate : 7.2);
  return Math.max(50, Math.round(usd * 100));
}

function formatPackWithUsd(pack: CreditPackDef, rate: number) {
  const usdCents = cnyToUsdCents(pack.priceCny, rate);
  return {
    id: pack.id,
    passType: pack.passType,
    credits: pack.credits,
    priceCny: pack.priceCny,
    priceUsd: Number((usdCents / 100).toFixed(2)),
    titleZh: pack.titleZh,
    titleEn: pack.titleEn,
    badgeZh: pack.badgeZh,
    badgeEn: pack.badgeEn,
  };
}

function verifyCreemSignature(rawBody: string, sigHeader: string, secret: string): boolean {
  const computed = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const cleanHeader = sigHeader.trim().replace(/^sha256=/i, "");
  try {
    const a = Buffer.from(computed, "hex");
    const b = Buffer.from(cleanHeader, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return computed === cleanHeader;
  }
}

let tablesReadyPromise: Promise<void> | null = null;

async function ensureCreatorTables(): Promise<void> {
  if (tablesReadyPromise) return tablesReadyPromise;
  tablesReadyPromise = (async () => {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_redeem_codes (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        packet_id INTEGER NOT NULL,
        creator_id TEXT NOT NULL,
        pass_type TEXT NOT NULL DEFAULT 'permanent',
        used_by TEXT,
        used_at TIMESTAMPTZ,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      ALTER TABLE guide_redeem_codes
      ADD COLUMN IF NOT EXISTS pass_type TEXT NOT NULL DEFAULT 'permanent';
    `);
    await AppDataSource.query(`
      ALTER TABLE packet_purchase
      ADD COLUMN IF NOT EXISTS access_expires_at TIMESTAMPTZ;
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_code_credits (
        user_id TEXT PRIMARY KEY,
        day_credits INTEGER NOT NULL DEFAULT 0 CHECK (day_credits >= 0),
        perm_credits INTEGER NOT NULL DEFAULT 0 CHECK (perm_credits >= 0),
        total_day_purchased INTEGER NOT NULL DEFAULT 0,
        total_perm_purchased INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS credit_transactions (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        pass_type TEXT NOT NULL,
        delta INTEGER NOT NULL,
        tx_type TEXT NOT NULL,
        order_id INTEGER,
        packet_id INTEGER,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet_contacts (
        packet_id INTEGER PRIMARY KEY,
        user_id TEXT NOT NULL,
        contact_info TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_reviews (
        id SERIAL PRIMARY KEY,
        packet_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creator_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT,
        bio TEXT,
        payment_qr_url TEXT,
        payment_note TEXT,
        contact_info TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creem_saas_product_cache (
        pack_id TEXT NOT NULL,
        price_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        creem_mode TEXT NOT NULL,
        creem_product_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (pack_id, price_cents, currency, creem_mode)
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_clone_logs (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        source_packet_id INTEGER NOT NULL,
        source_packet_name TEXT NOT NULL,
        cloned_packet_id INTEGER NOT NULL,
        cloned_packet_name TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'showcase',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS quick_markers (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        type TEXT NOT NULL DEFAULT 'studio',
        lng TEXT NOT NULL,
        lat TEXT NOT NULL,
        address TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
  })();
  try {
    await tablesReadyPromise;
  } catch (err) {
    tablesReadyPromise = null;
    throw err;
  }
}

async function ensureUserCreditAccount(userId: string) {
  await AppDataSource.query(
    `INSERT INTO user_code_credits (user_id, day_credits, perm_credits)
     VALUES ($1, 2, 0)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
  const rows = await AppDataSource.query(
    `SELECT day_credits AS "dayCredits",
            perm_credits AS "permCredits",
            total_day_purchased AS "totalDayPurchased",
            total_perm_purchased AS "totalPermPurchased"
     FROM user_code_credits WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  return rows[0] || { dayCredits: 0, permCredits: 0, totalDayPurchased: 0, totalPermPurchased: 0 };
}

function parseId(raw: string): number | null {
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
  res.json({
    success: true,
    data: {
      baseCurrency: "CNY",
      cnyToUsdRate: creem.cnyToUsdRate,
      creemEnabled: creem.enabled,
      packs: CREDIT_PACKS.map((p) => formatPackWithUsd(p, creem.cnyToUsdRate)),
    },
  });
});

// ─── PUBLIC: GET /api/marketplace/:id/extras (reviews + creator contact only) ─
publicRouter.get("/marketplace/:id/extras", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const packetId = parseId(req.params.id);
    if (packetId === null) {
      return res.status(400).json({ success: false, message: "Invalid route ID" });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });
    if (!packet) {
      return res.status(404).json({ success: false, message: "Route not found" });
    }

    const [reviews, profileRows, packetContactRows] = await Promise.all([
      AppDataSource.query(
        `SELECT id, packet_id AS "packetId", user_id AS "userId", user_name AS "userName", rating, comment, created_at AS "createdAt"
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

    const baseProfile = profileRows[0] || {
      displayName: "Travel Creator",
      bio: "",
      contactInfo: "",
    };
    const packetContact = packetContactRows?.[0]?.contactInfo || "";

    res.json({
      success: true,
      data: {
        reviews,
        reviewCount,
        avgRating,
        creatorProfile: {
          displayName: baseProfile.displayName || "Travel Creator",
          bio: baseProfile.bio || "",
          contactInfo: packetContact || baseProfile.contactInfo || "",
        },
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
      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        const updatedOrders = await queryRunner.query(
          `UPDATE orders
           SET status = 'paid'
           WHERE id = $1 AND status = 'pending'
           RETURNING id, buyer_id AS "buyerId", item_id AS "itemId", item_type AS "itemType", quantity`,
          [orderIdNum]
        );

        if (!Array.isArray(updatedOrders) || updatedOrders.length === 0) {
          await queryRunner.commitTransaction();
          return res.json({ received: true, duplicate: true });
        }

        const dbOrder = updatedOrders[0];
        const buyerId = String(dbOrder.buyerId);
        const packId = String(dbOrder.itemId);
        const packDef = CREDIT_PACKS.find((p) => p.id === packId);

        if (packDef) {
          const isDay = packDef.passType === "1day";
          await queryRunner.query(
            `INSERT INTO user_code_credits (user_id, day_credits, perm_credits, total_day_purchased, total_perm_purchased, updated_at)
             VALUES ($1, $2, $3, $2, $3, NOW())
             ON CONFLICT (user_id) DO UPDATE SET
               day_credits = user_code_credits.day_credits + EXCLUDED.day_credits,
               perm_credits = user_code_credits.perm_credits + EXCLUDED.perm_credits,
               total_day_purchased = user_code_credits.total_day_purchased + EXCLUDED.total_day_purchased,
               total_perm_purchased = user_code_credits.total_perm_purchased + EXCLUDED.total_perm_purchased,
               updated_at = NOW()`,
            [buyerId, isDay ? packDef.credits : 0, isDay ? 0 : packDef.credits]
          );

          await queryRunner.query(
            `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, order_id, note)
             VALUES ($1, $2, $3, 'credit_pack_purchase', $4, $5)`,
            [buyerId, packDef.passType, packDef.credits, orderIdNum, `Creem ${packDef.id} (${checkoutId})`]
          );
        }

        await queryRunner.commitTransaction();
      } catch (txErr) {
        await queryRunner.rollbackTransaction();
        throw txErr;
      } finally {
        await queryRunner.release();
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Creem webhook error:", error);
    res.status(500).json({ success: false, message: "Webhook error" });
  }
});

// ─── AUTH: POST /api/credits/creem-checkout — 1st-Party SaaS Code Credits ────
authRouter.post("/credits/creem-checkout", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const packId = typeof req.body?.packId === "string" ? req.body.packId.trim() : "";
    const pack = CREDIT_PACKS.find((p) => p.id === packId);
    if (!pack) {
      return res.status(400).json({ success: false, message: "无效的额度包选项" });
    }

    const creem = getCreemConfig();
    if (!creem.enabled) {
      return res.status(503).json({
        success: false,
        creemEnabled: false,
        message: "Creem 支付暂未配置（请在环境变量配置 CREEM_API_KEY）",
      });
    }

    const priceCents = cnyToUsdCents(pack.priceCny, creem.cnyToUsdRate);
    const currency = "USD";

    // Resolve fixed Creem product ID (env override first, else cached 1st-party SaaS product)
    let creemProductId = (process.env[pack.envProductKey] || "").trim();
    if (!creemProductId) {
      const cached = await AppDataSource.query(
        `SELECT creem_product_id AS "productId"
         FROM creem_saas_product_cache
         WHERE pack_id = $1 AND price_cents = $2 AND currency = $3 AND creem_mode = $4
         LIMIT 1`,
        [pack.id, priceCents, currency, creem.mode]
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
          name: `PlanPinGo SaaS - ${pack.titleEn}`.slice(0, 120),
          description: `1st-party software quota for generating ${pack.credits} ${
            pack.passType === "1day" ? "24-hour" : "permanent"
          } Code-Gated travel map access key(s).`,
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
        return res.status(502).json({
          success: false,
          message: prodData?.message || "Creem SaaS 商品初始化失败，请检查 CREEM_API_KEY",
        });
      }
      creemProductId = String(prodData.id);

      await AppDataSource.query(
        `INSERT INTO creem_saas_product_cache (pack_id, price_cents, currency, creem_mode, creem_product_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (pack_id, price_cents, currency, creem_mode) DO NOTHING`,
        [pack.id, priceCents, currency, creem.mode, creemProductId]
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
        quantity: pack.credits,
        totalPrice: pack.priceCny.toFixed(2),
        status: "pending",
      })
    );

    const safeOrigin = sanitizeReturnOrigin(req.headers.origin);
    const successUrl = `${safeOrigin}/creator?paid=1&pack=${encodeURIComponent(pack.id)}`;

    const checkoutResp = await fetch(`${creem.baseUrl}/checkouts`, {
      method: "POST",
      headers: {
        "x-api-key": creem.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        product_id: creemProductId,
        request_id: String(pendingOrder.id),
        success_url: successUrl,
        metadata: {
          orderId: String(pendingOrder.id),
          packId: pack.id,
          passType: pack.passType,
          credits: String(pack.credits),
          buyerId: userId,
        },
      }),
    });

    const checkoutData = (await checkoutResp.json()) as any;
    if (!checkoutResp.ok || !checkoutData?.checkout_url) {
      console.error("[Creem] Checkout creation error:", checkoutData);
      return res.status(502).json({
        success: false,
        message: checkoutData?.message || "Creem 结账会话创建失败，请稍后重试",
      });
    }

    res.json({
      success: true,
      data: {
        url: checkoutData.checkout_url,
        checkoutId: checkoutData.id,
        orderId: pendingOrder.id,
        chargedUsd: (priceCents / 100).toFixed(2),
        priceCny: pack.priceCny.toFixed(2),
      },
    });
  } catch (error) {
    console.error("Error creating Creem SaaS checkout:", error);
    res.status(500).json({ success: false, message: "创建结账会话失败，请稍后重试" });
  }
});

// ─── Helper: Clone & bind permanent copy to buyer account on permanent redeem ─
async function bindPermanentCopyToBuyer(sourcePacket: Packet, buyerId: string): Promise<number> {
  const dayRepo = AppDataSource.getRepository(ItineraryDay);
  const markerRepo = AppDataSource.getRepository(Marker);
  const sourceDays = (
    await dayRepo.find({ where: { packetId: sourcePacket.id.toString() }, order: { sortOrder: "ASC" } })
  ).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const sourceDayIds = sourceDays.map((d) => d.id);
  const sourceMarkers =
    sourceDayIds.length > 0
      ? await markerRepo.find({ where: { dayId: In(sourceDayIds) }, order: { sortOrder: "ASC" } })
      : [];

  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();
  try {
    const txPacketRepo = queryRunner.manager.getRepository(Packet);
    const txDayRepo = queryRunner.manager.getRepository(ItineraryDay);
    const txMarkerRepo = queryRunner.manager.getRepository(Marker);

    const boundPacket = await txPacketRepo.save(
      txPacketRepo.create({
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
        txDayRepo.create({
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
          txMarkerRepo.create({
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

    if (newDays.length > 0) await txDayRepo.save(newDays);
    if (newMarkers.length > 0) await txMarkerRepo.save(newMarkers);

    await queryRunner.commitTransaction();
    return boundPacket.id;
  } catch (err) {
    await queryRunner.rollbackTransaction();
    throw err;
  } finally {
    await queryRunner.release();
  }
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

    const updated = await AppDataSource.query(
      expectedPacketId
        ? `UPDATE guide_redeem_codes
           SET used_by = $1, used_at = NOW()
           WHERE code = $2 AND packet_id = $3 AND used_by IS NULL
           RETURNING id, code, packet_id AS "packetId", pass_type AS "passType"`
        : `UPDATE guide_redeem_codes
           SET used_by = $1, used_at = NOW()
           WHERE code = $2 AND used_by IS NULL
           RETURNING id, code, packet_id AS "packetId", pass_type AS "passType"`,
      expectedPacketId ? [userId, rawCode, expectedPacketId] : [userId, rawCode]
    );

    if (!Array.isArray(updated) || updated.length === 0) {
      return res.status(400).json({
        success: false,
        message: "兑换码无效或已被使用，请核对后重试",
      });
    }

    const packetId = Number(updated[0].packetId);
    const passType: PassType = updated[0].passType === "1day" ? "1day" : "permanent";

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });
    if (!packet) {
      return res.status(404).json({ success: false, message: "该兑换码对应的路线不存在" });
    }

    const accessExpiresAt =
      passType === "1day" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;

    const orderRepo = AppDataSource.getRepository(Orders);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);

    const order = await orderRepo.save(
      orderRepo.create({
        orderNumber: `RDM-${Date.now()}-${crypto.randomInt(100, 999)}`,
        buyerId: userId,
        sellerId: packet.userId,
        itemId: packetId.toString(),
        itemType: "packet",
        quantity: 1,
        totalPrice: "0.00",
        status: "paid",
      })
    );

    const existingPurchase = await purchaseRepo.findOne({
      where: { userId, itemId: packetId.toString(), itemType: "packet" },
    });
    if (!existingPurchase) {
      await purchaseRepo.save(
        purchaseRepo.create({
          userId,
          itemId: packetId.toString(),
          itemType: "packet",
          orderId: order.id,
          acquiredAt: new Date(),
          accessExpiresAt,
          revoked: false,
        })
      );
    } else {
      // Never downgrade an existing permanent pass to 1day
      const keepPermanent =
        existingPurchase.revoked === false && existingPurchase.accessExpiresAt === null;
      existingPurchase.revoked = false;
      existingPurchase.orderId = order.id;
      existingPurchase.acquiredAt = new Date();
      existingPurchase.accessExpiresAt = keepPermanent ? null : accessExpiresAt;
      await purchaseRepo.save(existingPurchase);
    }

    let boundPacketId: number | null = null;
    if (passType === "permanent" && packet.userId !== userId) {
      try {
        boundPacketId = await bindPermanentCopyToBuyer(packet, userId);
      } catch (cloneErr) {
        console.warn("[Redeem] Permanent copy bind warning:", cloneErr);
      }
    }

    res.json({
      success: true,
      data: {
        unlocked: true,
        packetId,
        boundPacketId,
        guideName: packet.name,
        passType,
        accessExpiresAt: accessExpiresAt ? accessExpiresAt.toISOString() : null,
      },
      message:
        passType === "1day"
          ? `兑换成功！已开启「${packet.name}」24 小时访问权限`
          : `兑换成功！已永久绑定「${packet.name}」至你的账号`,
    });
  } catch (error) {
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

    const creem = getCreemConfig();
    const packetRepo = AppDataSource.getRepository(Packet);
    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);

    const myPackets = await packetRepo.find({
      where: { userId },
      order: { updatedAt: "DESC" },
    });
    const packetIds = myPackets.map((p) => p.id.toString());
    const packetNumIds = myPackets.map((p) => p.id);

    const [credits, profileRows, favs, purchases, reviewStats, codeStats, packetContacts, creditTxs] =
      await Promise.all([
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
                      COUNT(*) FILTER (WHERE used_by IS NULL AND pass_type = '1day')::int AS "unusedDayCodes",
                      COUNT(*) FILTER (WHERE used_by IS NULL AND pass_type <> '1day')::int AS "unusedPermCodes",
                      COUNT(*) FILTER (WHERE used_by IS NOT NULL)::int AS "usedCodes"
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
          `SELECT id, pass_type AS "passType", delta, tx_type AS "txType", packet_id AS "packetId", note, created_at AS "createdAt"
           FROM credit_transactions
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 30`,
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
      { unusedCodes: number; unusedDayCodes: number; unusedPermCodes: number; usedCodes: number }
    >();
    codeStats.forEach((c: any) =>
      codeMap.set(Number(c.packetId), {
        unusedCodes: Number(c.unusedCodes) || 0,
        unusedDayCodes: Number(c.unusedDayCodes) || 0,
        unusedPermCodes: Number(c.unusedPermCodes) || 0,
        usedCodes: Number(c.usedCodes) || 0,
      })
    );

    const contactMap = new Map<number, string>();
    packetContacts.forEach((r: any) => contactMap.set(Number(r.packetId), String(r.contactInfo || "")));

    let totalViews = 0;
    let totalRedeemed = 0;
    let totalUnusedCodes = 0;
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
      };
      const redeemedCount = Math.max(redeemedMap.get(pidStr) || 0, codes.usedCodes);
      const isCodeGated = p.shareType === "code_gated" || (parseFloat(p.cost || "0") || 0) > 0;

      totalViews += views;
      totalRedeemed += redeemedCount;
      totalUnusedCodes += codes.unusedCodes;
      totalReviews += rev.reviewCount;
      weightedRating += rev.avgRating * rev.reviewCount;

      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        isPublic: Boolean(p.isPublic),
        isCodeGated,
        shareType: p.shareType || "private",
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
        profile,
        creemEnabled: creem.enabled,
        cnyToUsdRate: creem.cnyToUsdRate,
        credits,
        creditPacks: CREDIT_PACKS.map((p) => formatPackWithUsd(p, creem.cnyToUsdRate)),
        creditTransactions: creditTxs,
        summary: {
          totalGuides: guides.length,
          codeGatedGuides: guides.filter((g) => g.isCodeGated).length,
          totalViews,
          totalRedeemed,
          totalUnusedCodes,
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
        (contactInfo || "").trim().slice(0, 160),
      ]
    );

    res.json({ success: true, message: "创作者资料与联系方式已保存" });
  } catch (error) {
    console.error("Error saving creator profile:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: Batch generate 1-200 codes by deducting 1day or permanent credits ──
authRouter.post("/creator/guides/:id/codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid route ID" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, userId } });
    if (!packet) return res.status(404).json({ success: false, message: "Route not found or access denied" });

    const passType: PassType = req.body?.passType === "1day" ? "1day" : "permanent";
    const count = Math.min(200, Math.max(1, parseInt(String(req.body?.count || 10), 10) || 10));
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 100) : "";

    await ensureUserCreditAccount(userId);

    const queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const createdCodes: any[] = [];
    try {
      const creditRows = await queryRunner.query(
        `SELECT day_credits AS "dayCredits", perm_credits AS "permCredits"
         FROM user_code_credits
         WHERE user_id = $1
         FOR UPDATE`,
        [userId]
      );
      const currentBalance =
        passType === "1day"
          ? Number(creditRows[0]?.dayCredits || 0)
          : Number(creditRows[0]?.permCredits || 0);

      if (currentBalance < count) {
        await queryRunner.rollbackTransaction();
        return res.status(402).json({
          success: false,
          code: "INSUFFICIENT_CREDITS",
          passType,
          required: count,
          available: currentBalance,
          message:
            passType === "1day"
              ? `1日分享码额度不足（需 ${count} 点，当前仅剩 ${currentBalance} 点），请先购买额度包`
              : `永久卡额度不足（需 ${count} 点，当前仅剩 ${currentBalance} 点），请先购买额度包`,
        });
      }

      if (passType === "1day") {
        await queryRunner.query(
          `UPDATE user_code_credits SET day_credits = day_credits - $1, updated_at = NOW() WHERE user_id = $2`,
          [count, userId]
        );
      } else {
        await queryRunner.query(
          `UPDATE user_code_credits SET perm_credits = perm_credits - $1, updated_at = NOW() WHERE user_id = $2`,
          [count, userId]
        );
      }

      let attempts = 0;
      while (createdCodes.length < count && attempts < count * 4) {
        attempts += 1;
        const code = generateRedeemCode();
        const rows = await queryRunner.query(
          `INSERT INTO guide_redeem_codes (code, packet_id, creator_id, pass_type, note)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (code) DO NOTHING
           RETURNING id, code, pass_type AS "passType", note, created_at AS "createdAt"`,
          [code, packetId, userId, passType, note || null]
        );
        if (rows[0]) createdCodes.push(rows[0]);
      }

      await queryRunner.query(
        `INSERT INTO credit_transactions (user_id, pass_type, delta, tx_type, packet_id, note)
         VALUES ($1, $2, $3, 'batch_code_mint', $4, $5)`,
        [
          userId,
          passType,
          -createdCodes.length,
          packetId,
          `${packet.name.slice(0, 40)} ×${createdCodes.length}`,
        ]
      );

      // Ensure route is marked Code-Gated so recipients can unlock cleanly
      if (packet.shareType !== "code_gated") {
        await queryRunner.query(
          `UPDATE packet SET share_type = 'code_gated', is_public = true, cost = '0.00' WHERE id = $1`,
          [packetId]
        );
      }

      await queryRunner.commitTransaction();
    } catch (txErr) {
      await queryRunner.rollbackTransaction();
      throw txErr;
    } finally {
      await queryRunner.release();
    }

    res.status(201).json({
      success: true,
      data: createdCodes,
      message: `已扣减 ${createdCodes.length} 点额度，生成 ${createdCodes.length} 个${
        passType === "1day" ? "1日分享码" : "永久解锁卡"
      }`,
    });
  } catch (error) {
    console.error("Error generating redeem codes:", error);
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
       ORDER BY created_at DESC
       LIMIT 300`,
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
  sourceType: "marketplace" | "shared" | "showcase";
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

    const [orders, purchases, favorites, myPacketsCount, cloneLogs] = await Promise.all([
      orderRepo.find({ where: { buyerId: userId }, order: { createdAt: "DESC" }, take: 50 }),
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
        ...orders.map((o) => Number(o.itemId)).filter((n) => Number.isInteger(n) && n > 0),
        ...purchases.map((p) => Number(p.itemId)).filter((n) => Number.isInteger(n) && n > 0),
        ...favorites.map((f) => Number(f.packetId)).filter((n) => Number.isInteger(n) && n > 0),
      ])
    );

    const packets =
      referencedIds.length > 0 ? await packetRepo.find({ where: { id: In(referencedIds) } }) : [];
    const packetMap = new Map<string, Packet>();
    packets.forEach((p) => packetMap.set(String(p.id), p));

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
          const packDef = isCreditOrder ? CREDIT_PACKS.find((p) => p.id === o.itemId) : null;
          const pkt = !isCreditOrder ? packetMap.get(String(o.itemId)) : null;
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            packetId: !isCreditOrder ? Number(o.itemId) || null : null,
            guideName: isCreditOrder
              ? packDef?.titleZh || `SaaS 额度包 (${o.itemId})`
              : pkt?.name || `路线 #${o.itemId}`,
            isPublic: Boolean(pkt?.isPublic),
            totalPrice: Number(parseFloat(o.totalPrice || "0").toFixed(2)),
            status: o.status || "pending",
            channel: o.orderNumber?.startsWith("CRD-")
              ? "creem"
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

    const rows = await AppDataSource.query(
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
