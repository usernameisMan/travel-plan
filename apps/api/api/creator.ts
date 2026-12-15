import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import * as crypto from "crypto";
import { AppDataSource } from "../lib/data-source";
import { Packet } from "../lib/entities/Packet";
import { PacketFavorites } from "../lib/entities/PacketFavorites";
import { PacketPurchase } from "../lib/entities/PacketPurchase";
import { Orders } from "../lib/entities/Orders";
import { PaymentLog } from "../lib/entities/PaymentLog";
import { SellerPayout } from "../lib/entities/SellerPayout";
import { In } from "typeorm";

const publicRouter: ExpressRouter = Router();
const authRouter: ExpressRouter = Router();

function getPlatformFeeRate(): number {
  const parsed = parseFloat(process.env.PLATFORM_FEE_RATE || "0.10");
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 0.5) return 0.1;
  return parsed;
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
  return {
    enabled: Boolean(apiKey),
    apiKey,
    baseUrl,
    mode: isTest ? "test" : "live",
    webhookSecret,
    cnyToUsdRate,
  };
}

function computeCommissionSplit(total: number): {
  totalAmount: string;
  platformFee: string;
  sellerAmount: string;
} {
  const safeTotal = Math.max(0, Number(total) || 0);
  const feeRate = getPlatformFeeRate();
  const fee = Number((safeTotal * feeRate).toFixed(2));
  const seller = Number(Math.max(0, safeTotal - fee).toFixed(2));
  return {
    totalAmount: safeTotal.toFixed(2),
    platformFee: fee.toFixed(2),
    sellerAmount: seller.toFixed(2),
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
        used_by TEXT,
        used_at TIMESTAMPTZ,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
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
      CREATE TABLE IF NOT EXISTS creem_product_cache (
        packet_id INTEGER NOT NULL,
        price_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        creem_mode TEXT NOT NULL,
        creem_product_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (packet_id, price_cents, currency, creem_mode)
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
        source_type TEXT NOT NULL DEFAULT 'marketplace',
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

// ─── PUBLIC: GET /api/marketplace/:id/extras (reviews + creator payment info + Stripe flag) ──
publicRouter.get("/marketplace/:id/extras", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const packetId = parseId(req.params.id);
    if (packetId === null) {
      return res.status(400).json({ success: false, message: "Invalid guide ID" });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });
    if (!packet) {
      return res.status(404).json({ success: false, message: "Guide not found" });
    }

    const [reviews, profileRows] = await Promise.all([
      AppDataSource.query(
        `SELECT id, packet_id AS "packetId", user_id AS "userId", user_name AS "userName", rating, comment, created_at AS "createdAt"
         FROM guide_reviews
         WHERE packet_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [packetId]
      ),
      AppDataSource.query(
        `SELECT display_name AS "displayName", bio, payment_qr_url AS "paymentQrUrl", payment_note AS "paymentNote", contact_info AS "contactInfo"
         FROM creator_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [packet.userId]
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

    const creatorProfile = profileRows[0] || {
      displayName: "Travel Creator",
      bio: "",
      paymentQrUrl: "",
      paymentNote: "",
      contactInfo: "",
    };

    res.json({
      success: true,
      data: {
        reviews,
        reviewCount,
        avgRating,
        creatorProfile,
        creemEnabled: getCreemConfig().enabled,
        stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
        platformFeeRate: getPlatformFeeRate(),
      },
    });
  } catch (error) {
    console.error("Error fetching guide extras:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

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

// ─── PUBLIC: POST /api/payments/creem/webhook — Creem checkout completion ─────
publicRouter.post("/payments/creem/webhook", async (req: Request, res: Response) => {
  try {
    const creem = getCreemConfig();
    // Fail-CLOSED: never process unverified webhooks if secret is missing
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
      const paymentRef = `creem:${checkoutId}`;

      // Transactional + atomic state transition prevents concurrent webhook double-crediting
      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        // Atomically transition pending -> paid; if already paid, 0 rows returned (idempotent!)
        const updatedOrders = await queryRunner.query(
          `UPDATE orders
           SET status = 'paid'
           WHERE id = $1 AND status = 'pending'
           RETURNING id, buyer_id AS "buyerId", seller_id AS "sellerId", item_id AS "itemId", total_price AS "totalPrice"`,
          [orderIdNum]
        );

        if (!Array.isArray(updatedOrders) || updatedOrders.length === 0) {
          await queryRunner.commitTransaction();
          return res.json({ received: true, duplicate: true });
        }

        // Always trust our own DB order record (never blind-trust webhook metadata amounts/seller)
        const dbOrder = updatedOrders[0];
        const buyerId = String(dbOrder.buyerId);
        const sellerId = String(dbOrder.sellerId);
        const packetId = String(dbOrder.itemId);
        const totalNum = parseFloat(String(dbOrder.totalPrice || "0")) || 0;

        const purchaseRepo = queryRunner.manager.getRepository(PacketPurchase);
        const paymentLogRepo = queryRunner.manager.getRepository(PaymentLog);

        const existingPurchase = await purchaseRepo.findOne({
          where: { userId: buyerId, itemId: packetId, itemType: "packet" },
        });
        if (!existingPurchase) {
          await purchaseRepo.save(
            purchaseRepo.create({
              userId: buyerId,
              itemId: packetId,
              itemType: "packet",
              orderId: orderIdNum,
              acquiredAt: new Date(),
              revoked: false,
            })
          );
        } else if (existingPurchase.revoked) {
          existingPurchase.revoked = false;
          existingPurchase.orderId = orderIdNum;
          existingPurchase.acquiredAt = new Date();
          await purchaseRepo.save(existingPurchase);
        }

        // Prevent self-purchase earnings inflation
        if (buyerId !== sellerId && totalNum > 0) {
          const split = computeCommissionSplit(totalNum);
          await paymentLogRepo.save(
            paymentLogRepo.create({
              orderId: String(orderIdNum),
              buyerId,
              sellerId,
              totalAmount: split.totalAmount,
              platformFee: split.platformFee,
              sellerAmount: split.sellerAmount,
              stripePaymentIntent: paymentRef,
              paidAt: new Date(),
              status: "succeeded",
            })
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

// ─── PUBLIC: POST /api/payments/stripe/webhook — Stripe checkout completion ───
publicRouter.post("/payments/stripe/webhook", async (req: Request, res: Response) => {
  try {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (webhookSecret) {
      const sigHeader = req.headers["stripe-signature"];
      const rawBody = (req as any).rawBody || JSON.stringify(req.body);
      if (typeof sigHeader === "string") {
        const parts = Object.fromEntries(
          sigHeader.split(",").map((kv) => kv.split("="))
        );
        const timestamp = parts.t;
        const v1 = parts.v1;
        if (timestamp && v1) {
          const expected = crypto
            .createHmac("sha256", webhookSecret)
            .update(`${timestamp}.${rawBody}`)
            .digest("hex");
          if (expected !== v1) {
            return res.status(400).json({ success: false, message: "Invalid Stripe signature" });
          }
        }
      }
    }

    const event = req.body;
    if (event?.type === "checkout.session.completed") {
      const session = event.data?.object;
      const packetId = session?.metadata?.packetId;
      const buyerId = session?.metadata?.buyerId;
      const sellerId = session?.metadata?.sellerId;
      const orderId = session?.metadata?.orderId;
      const amountTotal = ((session?.amount_total || 0) / 100).toFixed(2);

      if (packetId && buyerId) {
        const orderRepo = AppDataSource.getRepository(Orders);
        const purchaseRepo = AppDataSource.getRepository(PacketPurchase);
        const paymentLogRepo = AppDataSource.getRepository(PaymentLog);

        if (orderId) {
          await orderRepo.update({ id: Number(orderId) }, { status: "paid" });
        }

        const existingPurchase = await purchaseRepo.findOne({
          where: { userId: buyerId, itemId: String(packetId), itemType: "packet" },
        });
        if (!existingPurchase) {
          await purchaseRepo.save(
            purchaseRepo.create({
              userId: buyerId,
              itemId: String(packetId),
              itemType: "packet",
              orderId: orderId ? Number(orderId) : undefined,
              acquiredAt: new Date(),
              revoked: false,
            })
          );
        }

        const split = computeCommissionSplit(parseFloat(amountTotal) || 0);
        await paymentLogRepo.save(
          paymentLogRepo.create({
            orderId: String(orderId || session.id),
            buyerId,
            sellerId: sellerId || "",
            totalAmount: split.totalAmount,
            platformFee: split.platformFee,
            sellerAmount: split.sellerAmount,
            stripePaymentIntent: String(session.payment_intent || session.id),
            paidAt: new Date(),
            status: "succeeded",
          })
        );
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook error:", error);
    res.status(500).json({ success: false, message: "Webhook error" });
  }
});

// ─── AUTH: POST /api/marketplace/redeem-code — Global redeem by code alone ────
authRouter.post("/marketplace/redeem-code", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const rawCode = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";

    if (!userId) return res.status(401).json({ success: false, message: "请先登录后再兑换" });
    if (!rawCode) {
      return res.status(400).json({ success: false, message: "请输入有效的兑换码" });
    }

    // Atomically claim any unused code matching `rawCode`
    const updated = await AppDataSource.query(
      `UPDATE guide_redeem_codes
       SET used_by = $1, used_at = NOW()
       WHERE code = $2 AND used_by IS NULL
       RETURNING id, code, packet_id AS "packetId"`,
      [userId, rawCode]
    );

    if (!Array.isArray(updated) || updated.length === 0) {
      return res.status(400).json({
        success: false,
        message: "兑换码无效或已被使用，请核对后重试",
      });
    }

    const packetId = Number(updated[0].packetId);
    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });
    if (!packet) {
      return res.status(404).json({ success: false, message: "该兑换码对应的攻略不存在" });
    }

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
        totalPrice: packet.cost || "0.00",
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
          revoked: false,
        })
      );
    } else if (existingPurchase.revoked) {
      existingPurchase.revoked = false;
      existingPurchase.orderId = order.id;
      existingPurchase.acquiredAt = new Date();
      await purchaseRepo.save(existingPurchase);
    }

    res.json({
      success: true,
      data: {
        unlocked: true,
        packetId,
        guideName: packet.name,
      },
      message: `兑换成功！已获得攻略「${packet.name}」`,
    });
  } catch (error) {
    console.error("Error redeeming global code:", error);
    res.status(500).json({ success: false, message: "兑换失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/marketplace/:id/redeem — Unlock guide via 1-time code ────
authRouter.post("/marketplace/:id/redeem", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    const rawCode = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";

    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null || !rawCode) {
      return res.status(400).json({ success: false, message: "请输入有效的兑换码" });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, isPublic: true } });
    if (!packet) return res.status(404).json({ success: false, message: "攻略不存在" });
    if (packet.userId === userId) {
      return res.status(400).json({ success: false, message: "不能购买自己发布的攻略" });
    }

    // Atomically claim unused code
    const updated = await AppDataSource.query(
      `UPDATE guide_redeem_codes
       SET used_by = $1, used_at = NOW()
       WHERE code = $2 AND packet_id = $3 AND used_by IS NULL
       RETURNING id, code`,
      [userId, rawCode, packetId]
    );

    if (!Array.isArray(updated) || updated.length === 0) {
      return res.status(400).json({
        success: false,
        message: "兑换码无效或已被使用，请核对后重试",
      });
    }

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
        totalPrice: packet.cost || "0.00",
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
          revoked: false,
        })
      );
    } else if (existingPurchase.revoked) {
      existingPurchase.revoked = false;
      existingPurchase.orderId = order.id;
      existingPurchase.acquiredAt = new Date();
      await purchaseRepo.save(existingPurchase);
    }

    res.json({ success: true, data: { unlocked: true }, message: "兑换成功，已解锁全部攻略！" });
  } catch (error) {
    console.error("Error redeeming code:", error);
    res.status(500).json({ success: false, message: "兑换失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/marketplace/:id/creem-checkout — Create Creem Checkout ──
authRouter.post("/marketplace/:id/creem-checkout", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const creem = getCreemConfig();
    if (!creem.enabled) {
      return res.status(503).json({
        success: false,
        creemEnabled: false,
        message: "Creem 在线支付暂未配置（请在后端环境变量填入 CREEM_API_KEY），也可使用兑换码解锁",
      });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, isPublic: true } });
    if (!packet) return res.status(404).json({ success: false, message: "攻略不存在" });
    if (packet.userId === userId) {
      return res.status(400).json({ success: false, message: "不能购买自己发布的攻略" });
    }

    const rawPrice = parseFloat(packet.cost || "0");
    if (Number.isNaN(rawPrice) || rawPrice <= 0) {
      return res.status(400).json({ success: false, message: "该攻略为免费攻略，无需支付" });
    }

    // Creem charges in USD/EUR (minor units); convert CNY guide price to USD cents (min $1.00 = 100 cents)
    const guideCurrency = (packet.currencyCode || "CNY").toUpperCase();
    const usdAmount = guideCurrency === "USD" ? rawPrice : rawPrice / creem.cnyToUsdRate;
    const priceCents = Math.max(100, Math.round(usdAmount * 100));
    const chargeCurrency = guideCurrency === "EUR" ? "EUR" : "USD";

    // Look up or dynamically create a Creem one-time product for this guide + price
    const cachedRows = await AppDataSource.query(
      `SELECT creem_product_id AS "creemProductId"
       FROM creem_product_cache
       WHERE packet_id = $1 AND price_cents = $2 AND currency = $3 AND creem_mode = $4
       LIMIT 1`,
      [packetId, priceCents, chargeCurrency, creem.mode]
    );

    let creemProductId: string = cachedRows[0]?.creemProductId || "";

    if (!creemProductId) {
      const prodResp = await fetch(`${creem.baseUrl}/products`, {
        method: "POST",
        headers: {
          "x-api-key": creem.apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: `PlanPinGo Guide: ${packet.name}`.slice(0, 100),
          description: (packet.description || "Interactive 3D travel map guide on PlanPinGo").slice(0, 300),
          price: priceCents,
          currency: chargeCurrency,
          billing_type: "one-time",
        }),
      });
      const prodData = (await prodResp.json()) as any;
      if (!prodResp.ok || !prodData?.id) {
        console.error("[Creem] Create product error:", prodData);
        return res.status(502).json({
          success: false,
          message: prodData?.message || "Creem 商品创建失败，请检查 CREEM_API_KEY",
        });
      }
      creemProductId = String(prodData.id);
      await AppDataSource.query(
        `INSERT INTO creem_product_cache (packet_id, price_cents, currency, creem_mode, creem_product_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (packet_id, price_cents, currency, creem_mode) DO UPDATE SET creem_product_id = EXCLUDED.creem_product_id`,
        [packetId, priceCents, chargeCurrency, creem.mode, creemProductId]
      );
    }

    const orderRepo = AppDataSource.getRepository(Orders);
    const pendingOrder = await orderRepo.save(
      orderRepo.create({
        orderNumber: `CRM-${Date.now()}-${crypto.randomInt(100, 999)}`,
        buyerId: userId,
        sellerId: packet.userId,
        itemId: packetId.toString(),
        itemType: "packet",
        quantity: 1,
        totalPrice: rawPrice.toFixed(2),
        status: "pending",
      })
    );

    const origin = sanitizeReturnOrigin(req.body?.origin);

    const checkoutResp = await fetch(`${creem.baseUrl}/checkouts`, {
      method: "POST",
      headers: {
        "x-api-key": creem.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        product_id: creemProductId,
        request_id: String(pendingOrder.id),
        success_url: `${origin}/travelPlans/${packetId}?creem=success`,
        ...(req.user?.email ? { customer: { email: req.user.email } } : {}),
        metadata: {
          orderId: String(pendingOrder.id),
          packetId: String(packetId),
          buyerId: userId,
          sellerId: packet.userId,
          guidePrice: rawPrice.toFixed(2),
          guideCurrency,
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
      },
    });
  } catch (error) {
    console.error("Error creating Creem checkout:", error);
    res.status(500).json({ success: false, message: "创建 Creem 支付失败，请稍后重试" });
  }
});

// ─── AUTH: POST /api/marketplace/:id/stripe-checkout — Create Stripe session ──
authRouter.post("/marketplace/:id/stripe-checkout", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      return res.status(503).json({
        success: false,
        stripeEnabled: false,
        message: "Stripe 支付暂未配置，请使用创作者收款码 + 兑换码解锁",
      });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, isPublic: true } });
    if (!packet) return res.status(404).json({ success: false, message: "Guide not found" });

    const priceNum = parseFloat(packet.cost || "0") || 0;
    if (priceNum <= 0) {
      return res.status(400).json({ success: false, message: "This guide is free" });
    }

    const orderRepo = AppDataSource.getRepository(Orders);
    const order = await orderRepo.save(
      orderRepo.create({
        orderNumber: `ORD-${Date.now()}-${crypto.randomInt(100, 999)}`,
        buyerId: userId,
        sellerId: packet.userId,
        itemId: packetId.toString(),
        itemType: "packet",
        quantity: 1,
        totalPrice: priceNum.toFixed(2),
        status: "pending",
      })
    );

    const originHeader = req.headers.origin || "https://planpingo.vercel.app";
    const successUrl =
      typeof req.body?.successUrl === "string"
        ? req.body.successUrl
        : `${originHeader}/travelPlans/${packetId}?paid=1`;
    const cancelUrl =
      typeof req.body?.cancelUrl === "string"
        ? req.body.cancelUrl
        : `${originHeader}/travelPlans/${packetId}`;

    const currency = (packet.currencyCode || "cny").toLowerCase();
    const unitAmount = Math.round(priceNum * 100);

    const form = new URLSearchParams();
    form.append("mode", "payment");
    form.append("success_url", successUrl);
    form.append("cancel_url", cancelUrl);
    form.append("line_items[0][price_data][currency]", currency);
    form.append("line_items[0][price_data][unit_amount]", String(unitAmount));
    form.append("line_items[0][price_data][product_data][name]", packet.name || "Travel Guide");
    if (packet.description) {
      form.append(
        "line_items[0][price_data][product_data][description]",
        packet.description.slice(0, 200)
      );
    }
    form.append("line_items[0][quantity]", "1");
    form.append("metadata[packetId]", packetId.toString());
    form.append("metadata[buyerId]", userId);
    form.append("metadata[sellerId]", packet.userId || "");
    form.append("metadata[orderId]", order.id.toString());

    const stripeResp = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
    const sessionData = (await stripeResp.json()) as any;
    if (!stripeResp.ok || !sessionData?.url) {
      console.error("Stripe checkout session error:", sessionData);
      return res.status(502).json({
        success: false,
        message: sessionData?.error?.message || "Failed to create Stripe checkout session",
      });
    }

    res.json({
      success: true,
      data: { checkoutUrl: sessionData.url, orderId: order.id },
    });
  } catch (error) {
    console.error("Error creating Stripe checkout:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: POST /api/marketplace/:id/reviews — Submit a review ────────────────
authRouter.post("/marketplace/:id/reviews", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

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

// ─── AUTH: DELETE /api/marketplace/:id/reviews/:reviewId ──────────────────────
authRouter.delete("/marketplace/:id/reviews/:reviewId", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const reviewId = parseId(req.params.reviewId);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (reviewId === null) return res.status(400).json({ success: false, message: "Invalid review ID" });

    await AppDataSource.query(
      `DELETE FROM guide_reviews WHERE id = $1 AND user_id = $2`,
      [reviewId, userId]
    );
    res.json({ success: true, message: "Review deleted" });
  } catch (error) {
    console.error("Error deleting review:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: Creator Studio — Dashboard & Profile & Redeem Code Management ──────
authRouter.get("/creator/dashboard", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);
    const orderRepo = AppDataSource.getRepository(Orders);
    const paymentLogRepo = AppDataSource.getRepository(PaymentLog);
    const sellerPayoutRepo = AppDataSource.getRepository(SellerPayout);

    const myPackets = await packetRepo.find({
      where: { userId },
      order: { updatedAt: "DESC" },
    });
    const packetIds = myPackets.map((p) => p.id.toString());
    const packetNumIds = myPackets.map((p) => p.id);

    const [profileRows, favs, purchases, recentOrders, reviewStats, codeStats, paymentLogs, payouts] = await Promise.all([
      AppDataSource.query(
        `SELECT display_name AS "displayName", bio, payment_qr_url AS "paymentQrUrl", payment_note AS "paymentNote", contact_info AS "contactInfo"
         FROM creator_profiles WHERE user_id = $1 LIMIT 1`,
        [userId]
      ),
      packetIds.length > 0 ? favRepo.find({ where: { packetId: In(packetIds) } }) : Promise.resolve([]),
      packetIds.length > 0
        ? purchaseRepo.find({ where: { itemId: In(packetIds), itemType: "packet" } })
        : Promise.resolve([]),
      orderRepo.find({
        where: { sellerId: userId },
        order: { createdAt: "DESC" },
        take: 20,
      }),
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
                    COUNT(*) FILTER (WHERE used_by IS NOT NULL)::int AS "usedCodes"
             FROM guide_redeem_codes WHERE packet_id = ANY($1::int[]) GROUP BY packet_id`,
            [packetNumIds]
          )
        : Promise.resolve([]),
      paymentLogRepo.find({
        where: { sellerId: userId, status: "succeeded" },
        order: { paidAt: "DESC" },
      }),
      sellerPayoutRepo.find({
        where: { sellerId: userId },
        order: { id: "DESC" },
        take: 30,
      }),
    ]);

    const favMap = new Map<string, number>();
    favs.forEach((f) => {
      const k = String(f.packetId);
      favMap.set(k, (favMap.get(k) || 0) + 1);
    });

    const salesMap = new Map<string, number>();
    purchases.forEach((p) => {
      if (!p.revoked) {
        const k = String(p.itemId);
        salesMap.set(k, (salesMap.get(k) || 0) + 1);
      }
    });

    const reviewMap = new Map<number, { reviewCount: number; avgRating: number }>();
    reviewStats.forEach((r: any) =>
      reviewMap.set(Number(r.packetId), {
        reviewCount: Number(r.reviewCount) || 0,
        avgRating: Number(Number(r.avgRating || 0).toFixed(1)),
      })
    );

    const codeMap = new Map<number, { unusedCodes: number; usedCodes: number }>();
    codeStats.forEach((c: any) =>
      codeMap.set(Number(c.packetId), {
        unusedCodes: Number(c.unusedCodes) || 0,
        usedCodes: Number(c.usedCodes) || 0,
      })
    );

    let totalViews = 0;
    let totalFavorites = 0;
    let totalSales = 0;
    let totalRevenue = 0;
    let totalReviews = 0;
    let weightedRating = 0;

    const guides = myPackets.map((p) => {
      const pidStr = p.id.toString();
      const price = parseFloat(p.cost || "0") || 0;
      const views = p.shareViews || 0;
      const favoritesCount = favMap.get(pidStr) || 0;
      const salesCount = salesMap.get(pidStr) || 0;
      const revenue = Number((salesCount * price).toFixed(2));
      const rev = reviewMap.get(p.id) || { reviewCount: 0, avgRating: 0 };
      const codes = codeMap.get(p.id) || { unusedCodes: 0, usedCodes: 0 };

      totalViews += views;
      totalFavorites += favoritesCount;
      totalSales += salesCount;
      totalRevenue += revenue;
      totalReviews += rev.reviewCount;
      weightedRating += rev.avgRating * rev.reviewCount;

      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        isPublic: Boolean(p.isPublic),
        price,
        currencyCode: p.currencyCode || "CNY",
        views,
        favoritesCount,
        salesCount,
        revenue,
        avgRating: rev.avgRating,
        reviewCount: rev.reviewCount,
        unusedCodes: codes.unusedCodes,
        usedCodes: codes.usedCodes,
        updatedAt: p.updatedAt,
      };
    });

    const profile = profileRows[0] || {
      displayName: req.user?.name || req.user?.nickname || "",
      bio: "",
      paymentQrUrl: "",
      paymentNote: "",
      contactInfo: "",
    };

    // Compute real-time 10% commission ledger from succeeded automated payment logs + seller payouts
    const grossEarnings = Number(
      paymentLogs.reduce((sum, l) => sum + (parseFloat(l.totalAmount || "0") || 0), 0).toFixed(2)
    );
    const platformFees = Number(
      paymentLogs.reduce((sum, l) => sum + (parseFloat(l.platformFee || "0") || 0), 0).toFixed(2)
    );
    const netEarnings = Number(
      paymentLogs.reduce((sum, l) => sum + (parseFloat(l.sellerAmount || "0") || 0), 0).toFixed(2)
    );
    const paidOut = Number(
      payouts
        .filter((p) => p.status === "paid")
        .reduce((sum, p) => sum + (parseFloat(p.amount || "0") || 0), 0)
        .toFixed(2)
    );
    const pendingPayout = Number(
      payouts
        .filter((p) => p.status === "pending")
        .reduce((sum, p) => sum + (parseFloat(p.amount || "0") || 0), 0)
        .toFixed(2)
    );
    const availableBalance = Number(Math.max(0, netEarnings - paidOut - pendingPayout).toFixed(2));

    res.json({
      success: true,
      data: {
        profile,
        creemEnabled: getCreemConfig().enabled,
        stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
        ledger: {
          platformFeeRate: getPlatformFeeRate(),
          grossEarnings,
          platformFees,
          netEarnings,
          paidOut,
          pendingPayout,
          availableBalance,
        },
        payouts: payouts.map((p) => ({
          id: p.id,
          amount: Number(parseFloat(p.amount || "0").toFixed(2)),
          status: p.status || "pending",
          accountInfo: (p.stripeTransferId || "").replace(/^req:/, ""),
          transferredAt: p.transferredAt,
        })),
        summary: {
          totalGuides: guides.length,
          publishedGuides: guides.filter((g) => g.isPublic).length,
          totalViews,
          totalFavorites,
          totalSales,
          totalRevenue: Number(totalRevenue.toFixed(2)),
          avgRating: totalReviews > 0 ? Number((weightedRating / totalReviews).toFixed(1)) : 0,
          totalReviews,
        },
        guides,
        recentOrders: recentOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          itemId: o.itemId,
          totalPrice: o.totalPrice,
          status: o.status,
          createdAt: o.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("Error fetching creator dashboard:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

authRouter.put("/creator/profile", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const { displayName, bio, paymentQrUrl, paymentNote, contactInfo } = req.body as Record<string, string>;

    await AppDataSource.query(
      `INSERT INTO creator_profiles (user_id, display_name, bio, payment_qr_url, payment_note, contact_info, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         bio = EXCLUDED.bio,
         payment_qr_url = EXCLUDED.payment_qr_url,
         payment_note = EXCLUDED.payment_note,
         contact_info = EXCLUDED.contact_info,
         updated_at = NOW()`,
      [
        userId,
        (displayName || "").trim().slice(0, 80),
        (bio || "").trim().slice(0, 400),
        (paymentQrUrl || "").trim().slice(0, 500),
        (paymentNote || "").trim().slice(0, 300),
        (contactInfo || "").trim().slice(0, 120),
      ]
    );

    res.json({ success: true, message: "创作者资料与收款配置已保存" });
  } catch (error) {
    console.error("Error saving creator profile:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// Generate 1-20 one-time redeem codes for a guide
authRouter.post("/creator/guides/:id/codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, userId } });
    if (!packet) return res.status(404).json({ success: false, message: "Guide not found or access denied" });

    const count = Math.min(20, Math.max(1, parseInt(String(req.body?.count || 5), 10) || 5));
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 100) : "";

    const createdCodes: any[] = [];
    for (let i = 0; i < count; i++) {
      const code = generateRedeemCode();
      const rows = await AppDataSource.query(
        `INSERT INTO guide_redeem_codes (code, packet_id, creator_id, note)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO NOTHING
         RETURNING id, code, note, created_at AS "createdAt"`,
        [code, packetId, userId, note || null]
      );
      if (rows[0]) createdCodes.push(rows[0]);
    }

    res.status(201).json({
      success: true,
      data: createdCodes,
      message: `已生成 ${createdCodes.length} 个一次性兑换码`,
    });
  } catch (error) {
    console.error("Error generating redeem codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// List redeem codes for a guide
authRouter.get("/creator/guides/:id/codes", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const rows = await AppDataSource.query(
      `SELECT id, code, used_by AS "usedBy", used_at AS "usedAt", note, created_at AS "createdAt"
       FROM guide_redeem_codes
       WHERE packet_id = $1 AND creator_id = $2
       ORDER BY created_at DESC
       LIMIT 100`,
      [packetId, userId]
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("Error listing redeem codes:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTH: POST /api/creator/payouts — Request withdrawal of available balance ─
authRouter.post("/creator/payouts", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const requestedAmount = Number(parseFloat(String(req.body?.amount ?? "")).toFixed(2));
    const payoutAccount =
      typeof req.body?.payoutAccount === "string" ? req.body.payoutAccount.trim().slice(0, 180) : "";

    if (Number.isNaN(requestedAmount) || requestedAmount < 1) {
      return res.status(400).json({ success: false, message: "最低提现金额为 ¥1.00" });
    }
    if (!payoutAccount) {
      return res.status(400).json({ success: false, message: "请填写收款账号（支付宝 / 微信 / 银行卡 / PayPal）" });
    }

    // Serialize per-user withdrawals using PostgreSQL transactional advisory lock (prevents double-withdrawal race)
    const queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    let created: SellerPayout;
    try {
      await queryRunner.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`payout:${userId}`]);

      const paymentLogRepo = queryRunner.manager.getRepository(PaymentLog);
      const sellerPayoutRepo = queryRunner.manager.getRepository(SellerPayout);

      const [paymentLogs, payouts] = await Promise.all([
        paymentLogRepo.find({ where: { sellerId: userId, status: "succeeded" } }),
        sellerPayoutRepo.find({ where: { sellerId: userId } }),
      ]);

      const netEarnings = paymentLogs.reduce((sum, l) => sum + (parseFloat(l.sellerAmount || "0") || 0), 0);
      const committed = payouts
        .filter((p) => p.status === "paid" || p.status === "pending")
        .reduce((sum, p) => sum + (parseFloat(p.amount || "0") || 0), 0);
      const availableBalance = Number(Math.max(0, netEarnings - committed).toFixed(2));

      if (requestedAmount > availableBalance) {
        await queryRunner.rollbackTransaction();
        return res.status(400).json({
          success: false,
          message: `可提现余额不足（当前可提现 ¥${availableBalance.toFixed(2)}）`,
        });
      }

      created = await sellerPayoutRepo.save(
        sellerPayoutRepo.create({
          sellerId: userId,
          amount: requestedAmount.toFixed(2),
          stripeTransferId: `req:${payoutAccount}`,
          status: "pending",
        })
      );
      await queryRunner.commitTransaction();
    } catch (txErr) {
      await queryRunner.rollbackTransaction();
      throw txErr;
    } finally {
      await queryRunner.release();
    }

    res.status(201).json({
      success: true,
      data: {
        id: created.id,
        amount: requestedAmount,
        status: created.status,
        accountInfo: payoutAccount,
      },
      message: `提现申请已提交（¥${requestedAmount.toFixed(2)}），平台审核打款后状态将更新为已打款`,
    });
  } catch (error) {
    console.error("Error requesting payout:", error);
    res.status(500).json({ success: false, message: "提交提现申请失败，请稍后重试" });
  }
});

export async function recordCloneLog(params: {
  userId: string;
  sourcePacketId: number;
  sourcePacketName: string;
  clonedPacketId: number;
  clonedPacketName: string;
  sourceType: "marketplace" | "shared";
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

// ─── AUTH: GET /api/me/activity — Personal orders, purchases, favorites, clones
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
      purchaseRepo.find({ where: { userId, itemType: "packet", revoked: false }, order: { acquiredAt: "DESC" }, take: 50 }),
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
          const pkt = packetMap.get(String(o.itemId));
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            packetId: Number(o.itemId) || null,
            guideName: pkt?.name || `Guide #${o.itemId}`,
            isPublic: Boolean(pkt?.isPublic),
            totalPrice: Number(parseFloat(o.totalPrice || "0").toFixed(2)),
            status: o.status || "pending",
            channel: o.orderNumber?.startsWith("CRM-")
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
            name: pkt?.name || `Guide #${p.itemId}`,
            description: pkt?.description || "",
            price: parseFloat(pkt?.cost || "0") || 0,
            isPublic: Boolean(pkt?.isPublic),
            acquiredAt: p.acquiredAt,
          };
        }),
        favoriteGuides: favorites.map((f) => {
          const pkt = packetMap.get(String(f.packetId));
          return {
            id: Number(f.packetId),
            name: pkt?.name || `Guide #${f.packetId}`,
            description: pkt?.description || "",
            price: parseFloat(pkt?.cost || "0") || 0,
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
