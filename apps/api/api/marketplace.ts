import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { Packet } from "../lib/entities/Packet";
import { ItineraryDay } from "../lib/entities/ItineraryDay";
import { Marker } from "../lib/entities/Marker";
import { PacketFavorites } from "../lib/entities/PacketFavorites";
import { PacketPurchase } from "../lib/entities/PacketPurchase";
import { recordCloneLog } from "./creator";
import { ensureCreatorTables } from "../lib/creator-tables";
import { isCodeGatedPacket, resolveRouteAccess } from "../lib/access";
import { findCreatorUserId, loadCreatorRefs, loadSubscriptions } from "../lib/creators";
import { optionalAuth } from "./middleware/auth";
import { visibleContact } from "../lib/contact";
import { In } from "typeorm";
import { v4 as uuidV4 } from "uuid";

const publicRouter: ExpressRouter = Router();
const authRouter: ExpressRouter = Router();

// PacketPurchase reads access_expires_at, which is added by ensureCreatorTables:
// without this, every route below fails on a database that has not been migrated yet
publicRouter.use(async (_req, res, next) => {
  try {
    await ensureCreatorTables();
    next();
  } catch (error) {
    console.error("Failed to prepare creator tables:", error);
    res.status(503).json({ success: false, message: "Database temporarily unavailable, please retry" });
  }
});

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const MAX_MARKETPLACE_PAGE_SIZE = 50;

// Non-negative integer query param capped at `max`; null when missing or invalid
function parsePageParam(raw: unknown, max: number): number | null {
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) return null;
  return Math.min(value, max);
}

function sortDays<T extends { sortOrder?: number | null; dayNumber?: string | null }>(days: T[]): T[] {
  return [...days].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (parseInt(a.dayNumber || "0", 10) || 0) - (parseInt(b.dayNumber || "0", 10) || 0);
  });
}

// Helper to enrich a list of packets with stats, previewCoords, creator contact, reviews & redemption counts
async function enrichMarketplacePackets(packets: Packet[], currentUserId?: string) {
  if (packets.length === 0) return [];

  const packetIds = packets.map((p) => p.id.toString());
  const packetNumIds = packets.map((p) => p.id);
  const creatorIds = Array.from(new Set(packets.map((p) => p.userId).filter(Boolean))) as string[];

  const dayRepo = AppDataSource.getRepository(ItineraryDay);
  const markerRepo = AppDataSource.getRepository(Marker);
  const favRepo = AppDataSource.getRepository(PacketFavorites);
  const purchaseRepo = AppDataSource.getRepository(PacketPurchase);

  const [
    allDays,
    allFavorites,
    allPurchases,
    contactRows,
    profileContacts,
    reviewStats,
    codeRedeemStats,
    creators,
    subscriptions,
  ] = await Promise.all([
      dayRepo.find({ where: { packetId: In(packetIds) } }),
      favRepo.find({ where: { packetId: In(packetIds) } }),
      purchaseRepo.find({ where: { itemId: In(packetIds), itemType: "packet" } }),
      packetNumIds.length > 0
        ? AppDataSource.query(
            `SELECT packet_id AS "packetId", contact_info AS "contactInfo"
             FROM packet_contacts WHERE packet_id = ANY($1::int[])`,
            [packetNumIds]
          ).catch(() => [])
        : Promise.resolve([]),
      creatorIds.length > 0
        ? AppDataSource.query(
            `SELECT user_id AS "userId", contact_info AS "contactInfo"
             FROM creator_profiles WHERE user_id = ANY($1::text[])`,
            [creatorIds]
          ).catch(() => [])
        : Promise.resolve([]),
      packetNumIds.length > 0
        ? AppDataSource.query(
            `SELECT packet_id AS "packetId", COUNT(*)::int AS "reviewCount", COALESCE(AVG(rating), 0)::float AS "avgRating"
             FROM guide_reviews WHERE packet_id = ANY($1::int[]) GROUP BY packet_id`,
            [packetNumIds]
          ).catch(() => [])
        : Promise.resolve([]),
      packetNumIds.length > 0
        ? AppDataSource.query(
            `SELECT packet_id AS "packetId", COUNT(DISTINCT used_by)::int AS "usedCodes"
             FROM guide_redeem_codes WHERE packet_id = ANY($1::int[]) GROUP BY packet_id`,
            [packetNumIds]
          ).catch(() => [])
        : Promise.resolve([]),
      loadCreatorRefs(creatorIds),
      loadSubscriptions(currentUserId),
    ]);

  const dayIds = allDays.map((d) => d.id);
  const allMarkers =
    dayIds.length > 0
      ? await markerRepo.find({ where: { dayId: In(dayIds) }, order: { sortOrder: "ASC" } })
      : [];

  const daysByPacket = new Map<string, ItineraryDay[]>();
  allDays.forEach((d) => {
    const key = String(d.packetId);
    const arr = daysByPacket.get(key) || [];
    arr.push(d);
    daysByPacket.set(key, arr);
  });

  const markersByDay = new Map<string, Marker[]>();
  allMarkers.forEach((m) => {
    const key = String(m.dayId);
    const arr = markersByDay.get(key) || [];
    arr.push(m);
    markersByDay.set(key, arr);
  });

  const favCountByPacket = new Map<string, number>();
  const userFavSet = new Set<string>();
  allFavorites.forEach((f) => {
    const key = String(f.packetId);
    favCountByPacket.set(key, (favCountByPacket.get(key) || 0) + 1);
    if (currentUserId && f.userId === currentUserId) {
      userFavSet.add(key);
    }
  });

  const salesCountByPacket = new Map<string, number>();
  const userPurchases = new Map<string, PacketPurchase>();
  allPurchases.forEach((p) => {
    if (p.revoked) return;
    const key = String(p.itemId);
    salesCountByPacket.set(key, (salesCountByPacket.get(key) || 0) + 1);
    if (currentUserId && p.userId === currentUserId) userPurchases.set(key, p);
  });

  const packetContactMap = new Map<string, string>();
  (contactRows || []).forEach((r: any) => {
    if (r.contactInfo) packetContactMap.set(String(r.packetId), String(r.contactInfo));
  });

  const profileContactMap = new Map<string, string>();
  (profileContacts || []).forEach((r: any) => {
    if (r.contactInfo) profileContactMap.set(String(r.userId), String(r.contactInfo));
  });

  const reviewMap = new Map<string, { reviewCount: number; avgRating: number }>();
  (reviewStats || []).forEach((r: any) => {
    reviewMap.set(String(r.packetId), {
      reviewCount: Number(r.reviewCount) || 0,
      avgRating: Number(Number(r.avgRating || 0).toFixed(1)),
    });
  });

  const codeUsedMap = new Map<string, number>();
  (codeRedeemStats || []).forEach((r: any) => {
    codeUsedMap.set(String(r.packetId), Number(r.usedCodes) || 0);
  });

  return packets.map((packet) => {
    const pid = String(packet.id);
    const sortedDays = sortDays(daysByPacket.get(pid) || []);
    const isCodeGated = isCodeGatedPacket(packet);
    const access = resolveRouteAccess(
      packet,
      currentUserId,
      userPurchases.get(pid),
      subscriptions.get(packet.userId)
    );

    // Strict anti-leak protection: unredeemed Code-Gated guides NEVER expose exact stop coordinates
    const previewCoords: Array<[number, number]> = [];
    let coarseCenter: [number, number] | null = null;
    let places = 0;

    for (const d of sortedDays) {
      const ms = markersByDay.get(String(d.id)) || [];
      places += ms.length;
      for (const m of ms) {
        const lng = parseFloat(String(m.lng));
        const lat = parseFloat(String(m.lat));
        if (!Number.isNaN(lng) && !Number.isNaN(lat) && (lng !== 0 || lat !== 0)) {
          if (!coarseCenter) {
            coarseCenter = [Number(lng.toFixed(1)), Number(lat.toFixed(1))];
          }
          if (access.unlocked && previewCoords.length < 8) {
            previewCoords.push([lng, lat]);
          }
        }
      }
    }

    const redeemedCount = Math.max(salesCountByPacket.get(pid) || 0, codeUsedMap.get(pid) || 0);
    const rev = reviewMap.get(pid) || { reviewCount: 0, avgRating: 0 };
    const creatorContact = visibleContact(
      packetContactMap.get(pid) || (packet.userId ? profileContactMap.get(packet.userId) : "") || "",
      currentUserId
    );

    return {
      id: packet.id,
      name: packet.name,
      description: packet.description || "",
      coverImgUrl: packet.coverImgUrl || null,
      isCodeGated,
      isPaid: isCodeGated,
      price: 0,
      currencyCode: "CNY",
      days: sortedDays.length,
      places,
      previewCoords,
      coarseCenter,
      views: packet.shareViews || 0,
      favoritesCount: favCountByPacket.get(pid) || 0,
      redeemedCount,
      salesCount: redeemedCount,
      reviewCount: rev.reviewCount,
      avgRating: rev.avgRating,
      creatorContact,
      contactRequiresLogin: !currentUserId,
      creator: creators.get(packet.userId) || null,
      accessExpiresAt: access.expiresAt?.toISOString() ?? null,
      isFavorited: userFavSet.has(pid),
      isPurchased: access.unlocked,
      isOwner: access.isOwner,
      createdAt: packet.createdAt,
      updatedAt: packet.updatedAt,
    };
  });
}

// ─── GET /api/marketplace — Public list of shared & Code-Gated travel routes ─
publicRouter.get("/", optionalAuth, async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const modeFilter = typeof req.query.price === "string" ? req.query.price : "all";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "newest";

    const packetRepo = AppDataSource.getRepository(Packet);
    const packets = await packetRepo.find({
      where: { isPublic: true },
      order: { updatedAt: "DESC" },
    });

    let enriched = await enrichMarketplacePackets(packets, req.user?.sub);

    if (q) {
      enriched = enriched.filter(
        (p) =>
          (p.name || "").toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q) ||
          (p.creator?.name || "").toLowerCase().includes(q)
      );
    }

    if (modeFilter === "free") {
      enriched = enriched.filter((p) => !p.isCodeGated);
    } else if (modeFilter === "paid" || modeFilter === "code_gated") {
      enriched = enriched.filter((p) => p.isCodeGated);
    }

    if (sort === "popular") {
      enriched.sort(
        (a, b) =>
          b.views + b.favoritesCount * 3 + b.redeemedCount * 5 -
          (a.views + a.favoritesCount * 3 + a.redeemedCount * 5)
      );
    } else if (sort === "most_redeemed") {
      enriched.sort((a, b) => b.redeemedCount - a.redeemedCount);
    } else {
      enriched.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }

    // Optional paging for infinite scroll; without `limit` the whole list is returned as before
    const total = enriched.length;
    const limit = parsePageParam(req.query.limit, MAX_MARKETPLACE_PAGE_SIZE);
    if (limit !== null && limit > 0) {
      const offset = parsePageParam(req.query.offset, Number.MAX_SAFE_INTEGER) ?? 0;
      const page = enriched.slice(offset, offset + limit);
      const nextOffset = offset + page.length;
      return res.json({
        success: true,
        data: page,
        count: page.length,
        total,
        offset,
        hasMore: nextOffset < total,
        nextOffset,
      });
    }

    res.json({
      success: true,
      data: enriched,
      count: total,
      total,
      hasMore: false,
    });
  } catch (error) {
    console.error("Error listing marketplace guides:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── GET /api/marketplace/creators/:creatorId — A creator and all their public routes ─
publicRouter.get("/creators/:creatorId", optionalAuth, async (req: Request, res: Response) => {
  try {
    const creatorUserId = await findCreatorUserId(req.params.creatorId);
    if (!creatorUserId) {
      return res.status(404).json({ success: false, message: "Creator not found" });
    }
    const currentUserId = req.user?.sub;

    const [packets, profileRows, subscriptions] = await Promise.all([
      AppDataSource.getRepository(Packet).find({
        where: { userId: creatorUserId, isPublic: true },
        order: { updatedAt: "DESC" },
      }),
      AppDataSource.query(
        `SELECT display_name AS "name", bio, contact_info AS "contactInfo"
         FROM creator_profiles WHERE user_id = $1 LIMIT 1`,
        [creatorUserId]
      ),
      loadSubscriptions(currentUserId),
    ]);
    const routes = await enrichMarketplacePackets(packets, currentUserId);
    const profile = profileRows[0];

    res.json({
      success: true,
      data: {
        id: req.params.creatorId,
        name: (profile?.name || "").trim(),
        bio: profile?.bio || "",
        contactInfo: visibleContact(profile?.contactInfo, currentUserId),
        contactRequiresLogin: !currentUserId,
        isOwner: creatorUserId === currentUserId,
        subscriptionExpiresAt: subscriptions.get(creatorUserId)?.toISOString() ?? null,
        routes,
      },
    });
  } catch (error) {
    console.error("Error fetching creator page:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── GET /api/marketplace/:id — Guide detail with paywall teaser protection ───
publicRouter.get("/:id", optionalAuth, async (req: Request, res: Response) => {
  try {
    const packetId = parseId(req.params.id);
    if (packetId === null) {
      return res.status(400).json({ success: false, message: "Invalid guide ID" });
    }

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId } });

    const currentUserId = req.user?.sub;
    if (!packet) {
      return res.status(404).json({ success: false, message: "Guide not found" });
    }
    const [purchaseRow, subscriptions, creators] = await Promise.all([
      currentUserId
        ? AppDataSource.getRepository(PacketPurchase).findOne({
            where: { itemId: packet.id.toString(), itemType: "packet", userId: currentUserId },
          })
        : Promise.resolve(null),
      loadSubscriptions(currentUserId),
      loadCreatorRefs([packet.userId]),
    ]);
    const access = resolveRouteAccess(
      packet,
      currentUserId,
      purchaseRow,
      subscriptions.get(packet.userId)
    );
    const { isOwner, unlocked } = access;

    // Redeemed routes stay reachable for pass holders even after the creator unlists them
    if (!packet.isPublic && !unlocked) {
      return res.status(404).json({ success: false, message: "Guide not found" });
    }

    const isCodeGated = isCodeGatedPacket(packet);

    const dayRepo = AppDataSource.getRepository(ItineraryDay);
    const markerRepo = AppDataSource.getRepository(Marker);
    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);

    const [rawDays, favCount, userFav, salesCount, codeUsedRows, packetContactRows, profileContactRows] =
      await Promise.all([
        dayRepo.find({ where: { packetId: packet.id.toString() }, order: { sortOrder: "ASC" } }),
        favRepo.count({ where: { packetId: packet.id.toString() } }),
        currentUserId
          ? favRepo.findOne({ where: { packetId: packet.id.toString(), userId: currentUserId } })
          : Promise.resolve(null),
        purchaseRepo.count({ where: { itemId: packet.id.toString(), itemType: "packet" } }),
        AppDataSource.query(
          `SELECT COUNT(DISTINCT used_by)::int AS "usedCodes"
           FROM guide_redeem_codes WHERE packet_id = $1`,
          [packet.id]
        ).catch(() => []),
        AppDataSource.query(
          `SELECT contact_info AS "contactInfo" FROM packet_contacts WHERE packet_id = $1 LIMIT 1`,
          [packet.id]
        ).catch(() => []),
        packet.userId
          ? AppDataSource.query(
              `SELECT contact_info AS "contactInfo" FROM creator_profiles WHERE user_id = $1 LIMIT 1`,
              [packet.userId]
            ).catch(() => [])
          : Promise.resolve([]),
      ]);

    const redeemedCount = Math.max(salesCount, Number(codeUsedRows?.[0]?.usedCodes || 0));
    const creatorContact = visibleContact(
      String(packetContactRows?.[0]?.contactInfo || "") || String(profileContactRows?.[0]?.contactInfo || ""),
      currentUserId
    );

    const sortedDays = sortDays(rawDays);
    const dayIds = sortedDays.map((d) => d.id);
    const allMarkers =
      dayIds.length > 0
        ? await markerRepo.find({ where: { dayId: In(dayIds) }, order: { sortOrder: "ASC" } })
        : [];

    // Strict zero-preview paywall: unpaid paid guides NEVER leak real stop names, descriptions, or coordinates
    let totalStops = 0;
    let lockedStops = 0;

    const itineraryDays = sortedDays.map((day) => {
      const dayMarkers = allMarkers.filter((m) => String(m.dayId) === String(day.id));
      totalStops += dayMarkers.length;

      const markers = dayMarkers.map((m) => {
        if (unlocked) {
          return {
            id: m.id,
            title: m.title,
            description: m.description,
            type: m.type,
            lng: m.lng,
            lat: m.lat,
            sortOrder: m.sortOrder,
            locked: false,
          };
        }
        lockedStops += 1;
        return {
          id: m.id,
          title: "凭分享码解锁后查看完整地点与避坑攻略",
          description: "",
          type: "scenic",
          lng: null,
          lat: null,
          sortOrder: m.sortOrder,
          locked: true,
        };
      });

      return {
        id: day.id,
        // Day titles often contain place names, so they are content too
        name: unlocked ? day.name : "",
        dayNumber: day.dayNumber,
        description: unlocked ? day.description : "",
        sortOrder: day.sortOrder,
        markers,
      };
    });

    await packetRepo.increment({ id: packet.id }, "shareViews", 1);

    res.json({
      success: true,
      data: {
        id: packet.id,
        name: packet.name,
        description: packet.description || "",
        coverImgUrl: packet.coverImgUrl || null,
        isCodeGated,
        isPaid: isCodeGated,
        price: 0,
        currencyCode: "CNY",
        views: (packet.shareViews || 0) + 1,
        favoritesCount: favCount,
        redeemedCount,
        salesCount: redeemedCount,
        creatorContact,
        contactRequiresLogin: !currentUserId,
        creator: creators.get(packet.userId) || null,
        passType: access.passType,
        passExpired: access.expiredPassType !== null,
        expiredPassType: access.expiredPassType,
        // Only while a time-limited pass is what opens the route, so clients can lock it again on time
        accessExpiresAt: access.expiresAt?.toISOString() ?? null,
        isFavorited: Boolean(userFav),
        isOwner,
        unlocked,
        canClone: access.canClone,
        totalStops,
        lockedStops,
        createdAt: packet.createdAt,
        updatedAt: packet.updatedAt,
        itineraryDays,
      },
    });
  } catch (error) {
    console.error("Error fetching marketplace guide detail:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ─── AUTHENTICATED MARKETPLACE ROUTES ─────────────────────────────────────────

// GET /api/marketplace/my/library — User's favorited and unlocked guides, including those of subscribed creators
authRouter.get("/my/library", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);
    const packetRepo = AppDataSource.getRepository(Packet);

    const [favs, purchases, subscriptions] = await Promise.all([
      favRepo.find({ where: { userId }, order: { createdAt: "DESC" } }),
      purchaseRepo.find({ where: { userId, itemType: "packet" }, order: { acquiredAt: "DESC" } }),
      loadSubscriptions(userId),
    ]);

    const favIds = favs.map((f) => parseInt(f.packetId, 10)).filter((n) => !Number.isNaN(n));
    const purchaseIds = purchases
      .filter((p) => !p.revoked)
      .map((p) => parseInt(p.itemId, 10))
      .filter((n) => !Number.isNaN(n));
    const subscribedCreators = Array.from(subscriptions)
      .filter(([, expiresAt]) => expiresAt.getTime() > Date.now())
      .map(([creatorId]) => creatorId);

    const [favPackets, purchasedPackets, subscribedPackets] = await Promise.all([
      favIds.length > 0 ? packetRepo.find({ where: { id: In(favIds), isPublic: true } }) : Promise.resolve([]),
      purchaseIds.length > 0 ? packetRepo.find({ where: { id: In(purchaseIds) } }) : Promise.resolve([]),
      subscribedCreators.length > 0
        ? packetRepo.find({
            where: { userId: In(subscribedCreators), isPublic: true },
            order: { updatedAt: "DESC" },
          })
        : Promise.resolve([]),
    ]);
    const unlockedPackets = new Map(
      [...purchasedPackets, ...subscribedPackets.filter(isCodeGatedPacket)].map((p) => [p.id, p])
    );

    const [enrichedFavs, enrichedPurchases] = await Promise.all([
      enrichMarketplacePackets(favPackets, userId),
      enrichMarketplacePackets(Array.from(unlockedPackets.values()), userId),
    ]);

    res.json({
      success: true,
      data: {
        favorites: enrichedFavs,
        purchases: enrichedPurchases,
      },
    });
  } catch (error) {
    console.error("Error fetching user marketplace library:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// GET /api/marketplace/my/subscriptions — Creators this user subscribed to, ended ones included
authRouter.get("/my/subscriptions", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });

    const subscriptions = await loadSubscriptions(userId);
    const creators = await loadCreatorRefs(Array.from(subscriptions.keys()));
    res.json({
      success: true,
      data: Array.from(subscriptions, ([creatorId, expiresAt]) => ({
        creator: creators.get(creatorId),
        expiresAt: expiresAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error fetching subscriptions:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/marketplace/:id/favorite — Add to favorites
authRouter.post("/:id/favorite", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const favRepo = AppDataSource.getRepository(PacketFavorites);
    const existing = await favRepo.findOne({ where: { userId, packetId: packetId.toString() } });
    if (!existing) {
      await favRepo.save(favRepo.create({ userId, packetId: packetId.toString() }));
    }
    const count = await favRepo.count({ where: { packetId: packetId.toString() } });
    res.json({ success: true, data: { isFavorited: true, favoritesCount: count } });
  } catch (error) {
    console.error("Error favoriting guide:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// DELETE /api/marketplace/:id/favorite — Remove from favorites
authRouter.delete("/:id/favorite", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const favRepo = AppDataSource.getRepository(PacketFavorites);
    await favRepo.delete({ userId, packetId: packetId.toString() });
    const count = await favRepo.count({ where: { packetId: packetId.toString() } });
    res.json({ success: true, data: { isFavorited: false, favoritesCount: count } });
  } catch (error) {
    console.error("Error unfavoriting guide:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/marketplace/:id/acquire — Unlock / purchase a guide
authRouter.post("/:id/acquire", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const packet = await packetRepo.findOne({ where: { id: packetId, isPublic: true } });
    if (!packet) return res.status(404).json({ success: false, message: "Guide not found" });

    // Security: Code-Gated guides can ONLY be unlocked via valid redeem code
    if (isCodeGatedPacket(packet) && packet.userId !== userId) {
      return res.status(403).json({
        success: false,
        message: "该路线为「凭码解锁（Code-Gated）」，请使用有效分享码兑换解锁",
      });
    }

    const purchaseRepo = AppDataSource.getRepository(PacketPurchase);
    const existing = await purchaseRepo.findOne({
      where: { userId, itemId: packetId.toString(), itemType: "packet" },
    });

    if (!existing) {
      await purchaseRepo.save(
        purchaseRepo.create({
          userId,
          itemId: packetId.toString(),
          itemType: "packet",
          acquiredAt: new Date(),
          revoked: false,
        })
      );
    } else if (existing.revoked) {
      existing.revoked = false;
      existing.acquiredAt = new Date();
      await purchaseRepo.save(existing);
    }

    res.json({ success: true, data: { unlocked: true }, message: "Guide unlocked successfully" });
  } catch (error) {
    console.error("Error acquiring guide:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/marketplace/:id/clone — Fork an unlocked marketplace guide into My Trips
authRouter.post("/:id/clone", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseId(req.params.id);
    if (!userId) return res.status(401).json({ success: false, message: "User not authenticated" });
    if (packetId === null) return res.status(400).json({ success: false, message: "Invalid guide ID" });

    const packetRepo = AppDataSource.getRepository(Packet);
    const sourcePacket = await packetRepo.findOne({ where: { id: packetId } });
    if (!sourcePacket) return res.status(404).json({ success: false, message: "Guide not found" });

    const [purchase, subscriptions] = await Promise.all([
      AppDataSource.getRepository(PacketPurchase).findOne({
        where: { userId, itemId: packetId.toString(), itemType: "packet" },
      }),
      loadSubscriptions(userId),
    ]);
    const access = resolveRouteAccess(
      sourcePacket,
      userId,
      purchase,
      subscriptions.get(sourcePacket.userId)
    );
    if (!access.unlocked) {
      return sourcePacket.isPublic
        ? res.status(403).json({ success: false, message: "请先凭分享码解锁该路线" })
        : res.status(404).json({ success: false, message: "Guide not found" });
    }
    if (!access.canClone) {
      return res.status(403).json({
        success: false,
        code: "PERMANENT_PASS_REQUIRED",
        message: "1 日码和阅读订阅仅支持限时查看，使用永久卡后才能保存副本",
      });
    }

    const dayRepo = AppDataSource.getRepository(ItineraryDay);
    const markerRepo = AppDataSource.getRepository(Marker);
    const sourceDays = sortDays(
      await dayRepo.find({ where: { packetId: sourcePacket.id.toString() }, order: { sortOrder: "ASC" } })
    );
    const sourceDayIds = sourceDays.map((d) => d.id);
    const sourceMarkers =
      sourceDayIds.length > 0
        ? await markerRepo.find({ where: { dayId: In(sourceDayIds) }, order: { sortOrder: "ASC" } })
        : [];

    const queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let clonedPacket: Packet;
    try {
      const txPacketRepo = queryRunner.manager.getRepository(Packet);
      const txDayRepo = queryRunner.manager.getRepository(ItineraryDay);
      const txMarkerRepo = queryRunner.manager.getRepository(Marker);

      clonedPacket = await txPacketRepo.save(
        txPacketRepo.create({
          // Same title as the source, like a permanent-code copy; no English "(Copy)" suffix for readers
          name: sourcePacket.name,
          userId,
          description: sourcePacket.description,
          cost: "0.00",
          currencyCode: sourcePacket.currencyCode || "CNY",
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
            packetId: clonedPacket.id.toString(),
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
              packetId: clonedPacket.id.toString(),
              userId,
            })
          );
        });
      });

      if (newDays.length > 0) await txDayRepo.save(newDays);
      if (newMarkers.length > 0) await txMarkerRepo.save(newMarkers);

      await queryRunner.commitTransaction();
    } catch (txErr) {
      await queryRunner.rollbackTransaction();
      throw txErr;
    } finally {
      await queryRunner.release();
    }

    await recordCloneLog({
      userId,
      sourcePacketId: sourcePacket.id,
      sourcePacketName: sourcePacket.name,
      clonedPacketId: clonedPacket.id,
      clonedPacketName: clonedPacket.name,
      sourceType: "marketplace",
    });

    res.status(201).json({
      success: true,
      data: { id: clonedPacket.id, name: clonedPacket.name },
      message: "Cloned to your travel plans successfully",
    });
  } catch (error) {
    console.error("Error cloning marketplace guide:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export { publicRouter as marketplacePublicRouter, authRouter as marketplaceAuthRouter };
