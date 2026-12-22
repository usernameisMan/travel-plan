import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { Packet } from "../lib/entities/Packet";
import { ItineraryDay } from "../lib/entities/ItineraryDay";
import { Marker } from "../lib/entities/Marker";
import {
  CreatePacketDto,
  UpdatePacketWithItineraryDto,
  PacketListResponseDto,
  PacketSingleResponseDto,
  PacketErrorResponseDto,
  ItineraryDayDto,
  MarkerDto,
} from "../lib/dto/packet.dto";
import {
  CreatePacketWithItineraryDto,
  PacketWithItineraryResponseDto,
} from "../lib/dto/itinerary.dto";
import { validationMiddleware } from "./middleware/validation";
import { sanitizeContact } from "../lib/contact";
import { v4 as uuidV4 } from "uuid";
import * as crypto from "crypto";
import * as _ from "lodash";
import { In } from "typeorm";
import { PacketShareAccess } from "../lib/entities/PacketShareAccess";
import { recordCloneLog } from "./creator";
import { rewardReferralIfQualified } from "../lib/referrals";
import { ensureCreatorTables } from "../lib/creator-tables";
import { loadCreatorRefs, type CreatorRef } from "../lib/creators";
import {
  getAccessMode,
  isAdminDisabled,
  isCodeGatedPacket,
  isFreeSharePacket,
  shareModeCooldownEndsAt,
  type AccessMode,
} from "../lib/access";

// An admin took the route down: the creator may still edit it, but cannot publish or share it again
const ROUTE_DISABLED_BODY = {
  success: false,
  code: "ROUTE_DISABLED",
  message: "该路线已被官方停用，请联系客服",
};
import {
  CreateShareDto,
  ShareResponseDto,
  ShareErrorResponseDto,
} from "../lib/dto/share.dto";

const router: ExpressRouter = Router();

function parsePacketId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function sortDays<T extends { sortOrder?: number | null; dayNumber?: string | null }>(days: T[]): T[] {
  return [...days].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (parseInt(a.dayNumber || "0", 10) || 0) - (parseInt(b.dayNumber || "0", 10) || 0);
  });
}

// Per-route contact shown on the public card; empty when the table has not been created yet
async function loadCreatorContacts(packetIds: number[]): Promise<Map<number, string>> {
  if (packetIds.length === 0) return new Map();
  const rows: Array<{ packetId: number; contactInfo: string | null }> = await AppDataSource.query(
    `SELECT packet_id AS "packetId", contact_info AS "contactInfo"
     FROM packet_contacts WHERE packet_id = ANY($1::int[])`,
    [packetIds]
  ).catch(() => []);
  return new Map(rows.map((row) => [Number(row.packetId), row.contactInfo || ""]));
}

interface RedeemedAccess {
  packetId: number;
  redeemedAt: Date;
  accessExpiresAt: Date | null;
}

// The creator whose route this plan was copied from, so a saved copy still leads to them
async function loadOriginalCreator(packetId: number, userId: string): Promise<CreatorRef | null> {
  await ensureCreatorTables();
  const [source] = await AppDataSource.query(
    `SELECT p.user_id AS "creatorId"
     FROM guide_clone_logs l
     JOIN packet p ON p.id = l.source_packet_id
     WHERE l.cloned_packet_id = $1 AND p.user_id <> $2
     LIMIT 1`,
    [packetId, userId]
  );
  if (!source) return null;
  return (await loadCreatorRefs([source.creatorId])).get(source.creatorId) || null;
}

export interface CopiedFrom {
  name: string;
  creator: CreatorRef | null;
}

// Which of these plans are copies of someone else's route, so the list can say whose it was and the
// share dialog can ask for a new title before the copy is published under the same name.
async function loadCopiedFrom(packetIds: number[], userId: string): Promise<Map<number, CopiedFrom>> {
  if (packetIds.length === 0) return new Map();
  await ensureCreatorTables();
  const rows: Array<{ packetId: number; name: string; creatorId: string }> = await AppDataSource.query(
    `SELECT DISTINCT ON (l.cloned_packet_id)
            l.cloned_packet_id::int AS "packetId",
            l.source_packet_name AS "name",
            p.user_id AS "creatorId"
     FROM guide_clone_logs l
     JOIN packet p ON p.id = l.source_packet_id
     WHERE l.cloned_packet_id = ANY($1::int[]) AND l.user_id = $2 AND p.user_id <> $2
     ORDER BY l.cloned_packet_id, l.created_at DESC`,
    [packetIds, userId]
  ).catch((err: unknown) => {
    console.warn("Could not load copy sources:", err);
    return [];
  });
  const creators = await loadCreatorRefs(rows.map((row) => row.creatorId));
  return new Map(
    rows.map((row) => [
      Number(row.packetId),
      { name: row.name || "", creator: creators.get(row.creatorId) || null },
    ])
  );
}

// Routes this user can open through a code but does not own. A permanent code also saves a private
// copy, which is already one of the user's own packets, so those are left out.
async function loadRedeemedAccess(userId: string): Promise<Map<number, RedeemedAccess>> {
  await ensureCreatorTables();
  const rows: RedeemedAccess[] = await AppDataSource.query(
    `SELECT p.item_id::int AS "packetId", p.acquired_at AS "redeemedAt", p.access_expires_at AS "accessExpiresAt"
     FROM packet_purchase p
     WHERE p.user_id = $1
       AND p.item_type = 'packet'
       AND p.revoked IS NOT TRUE
       AND (p.access_expires_at IS NULL OR p.access_expires_at > NOW())
       AND EXISTS (
         SELECT 1 FROM guide_redeem_codes c WHERE c.used_by = $1 AND c.packet_id::text = p.item_id
       )
       AND (
         p.access_expires_at IS NOT NULL
         OR NOT EXISTS (
           SELECT 1 FROM guide_clone_logs l
           WHERE l.user_id = $1 AND l.source_packet_id::text = p.item_id AND l.source_type = 'redeem'
         )
       )`,
    [userId]
  );
  return new Map(rows.map((row) => [row.packetId, row]));
}

// GET /api/packets - Get all packets for current user, plus the routes unlocked with a code (`redeemed`)
router.get("/", async (req: Request, res: Response) => {
  try {
    console.log("=== GET /api/packets Debug Start ===");
    console.log("Request headers authorization:", req.headers.authorization ? "Present" : "Missing");
    console.log("Request user object:", req.user);
    
    const userId = req.user?.sub;
    console.log("Extracted userId:", userId);

    if (!userId) {
      console.log("❌ No userId found, returning 401");
      return res
        .status(401)
        .json(new PacketErrorResponseDto("User not authenticated"));
    }

    // Ensure DB is ready — retry if cold-starting
    if (!AppDataSource.isInitialized) {
      console.log("⏳ AppDataSource not initialized, attempting reconnect...");
      try {
        const { initializeDatabase } = await import("../lib/data-source");
        await initializeDatabase(3, 1500);
      } catch (dbErr) {
        console.error("❌ Database reconnect failed:", dbErr);
        return res
          .status(503)
          .json(new PacketErrorResponseDto("Database temporarily unavailable, please retry"));
      }
    }

    console.log("✅ Getting packet repository...");
    const packetRepository = AppDataSource.getRepository(Packet);
    const itineraryDayRepository = AppDataSource.getRepository(ItineraryDay);
    const markerRepository = AppDataSource.getRepository(Marker);

    console.log("🔍 Querying packets for userId:", userId);
    // get all packets of current user from database
    const userPackets = await packetRepository.find({
      where: { userId },
      order: { createdAt: "DESC" },
    });

    console.log("📦 Found packets count:", userPackets?.length || 0);
    console.log("📦 Packet sample (first item):", userPackets?.[0] ? {
      id: userPackets[0].id,
      name: userPackets[0].name,
      userId: userPackets[0].userId,
      createdAt: userPackets[0].createdAt
    } : "No packets");

    const redeemedAccess = await loadRedeemedAccess(userId);
    const redeemedPackets = (
      redeemedAccess.size > 0
        ? await packetRepository.find({ where: { id: In(Array.from(redeemedAccess.keys())) } })
        : []
    ).filter((packet) => !isAdminDisabled(packet));

    // Get packet IDs for batch query
    const packetIds = [...userPackets, ...redeemedPackets].map((packet) => packet.id.toString());

    // Batch query itinerary days for all packets
    const itineraryDays = packetIds.length > 0
      ? await itineraryDayRepository.find({
          where: { packetId: In(packetIds) },
        })
      : [];

    // Group itinerary days by packetId
    const itineraryDaysByPacketId = itineraryDays.reduce((acc, day) => {
      const packetId = day.packetId;
      if (!acc[packetId]) {
        acc[packetId] = [];
      }
      acc[packetId].push(day);
      return acc;
    }, {} as Record<string, typeof itineraryDays>);

    // Get all day IDs for batch query markers
    const dayIds = itineraryDays.map((day) => day.id);

    // Batch query markers for all itinerary days
    const markers = dayIds.length > 0
      ? await markerRepository.find({
          where: { dayId: In(dayIds) },
        })
      : [];

    // Group markers by dayId
    const markersByDayId = markers.reduce((acc, marker) => {
      const dayId = marker.dayId;
      if (!acc[dayId]) {
        acc[dayId] = [];
      }
      acc[dayId].push(marker);
      return acc;
    }, {} as Record<string, typeof markers>);

    // Calculate days, places, and preview coordinates for each packet
    const [contacts, copiedFrom, redeemedCreators] = await Promise.all([
      loadCreatorContacts(userPackets.map((packet) => packet.id)),
      loadCopiedFrom(userPackets.map((packet) => packet.id), userId),
      loadCreatorRefs(redeemedPackets.map((packet) => packet.userId)),
    ]);
    const getStats = (packet: Packet) => {
      const packetIdStr = packet.id.toString();
      const packetDays = sortDays(itineraryDaysByPacketId[packetIdStr] || []);
      const days = packetDays.length;

      const previewCoords: Array<[number, number]> = [];
      let places = 0;

      for (const day of packetDays) {
        const dayMarkers = (markersByDayId[day.id] || []).sort(
          (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
        );
        places += dayMarkers.length;
        for (const m of dayMarkers) {
          if (previewCoords.length >= 8) break;
          const lng = parseFloat(String(m.lng));
          const lat = parseFloat(String(m.lat));
          if (!Number.isNaN(lng) && !Number.isNaN(lat) && (lng !== 0 || lat !== 0)) {
            previewCoords.push([lng, lat]);
          }
        }
      }

      return { days, places, previewCoords };
    };

    const packetsWithStats = userPackets.map((packet) => ({
      ...packet,
      ...getStats(packet),
      creatorContact: contacts.get(packet.id) || "",
      copiedFrom: copiedFrom.get(packet.id) || null,
    }));
    const redeemed = redeemedPackets.map((packet) => ({
      id: packet.id,
      name: packet.name,
      description: packet.description || "",
      ...getStats(packet),
      creator: (packet.userId && redeemedCreators.get(packet.userId)) || null,
      redeemedAt: redeemedAccess.get(packet.id)!.redeemedAt,
      accessExpiresAt: redeemedAccess.get(packet.id)!.accessExpiresAt,
    }));

    console.log("📋 Creating response DTO...");
    const response = new PacketListResponseDto(packetsWithStats);
    console.log("✅ Response DTO created successfully");
    console.log("=== GET /api/packets Debug End ===");

    res.json({ ...response, redeemed });
  } catch (error) {
    console.error("❌ Error fetching user packets:");
    console.error("Error name:", (error as any)?.name);
    console.error("Error message:", (error as any)?.message);
    console.error("Error stack:", (error as any)?.stack);
    console.error("Full error object:", error);
    
    res
      .status(500)
      .json(
        new PacketErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// GET /api/packets/:id - Get specific packet details
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parsePacketId(req.params.id);

    if (!userId) {
      return res
        .status(401)
        .json(new PacketErrorResponseDto("User not authenticated"));
    }

    if (packetId === null) {
      return res
        .status(400)
        .json(new PacketErrorResponseDto("Invalid packet ID"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);
    const itineraryDayRepository = AppDataSource.getRepository(ItineraryDay);
    const markerRepository = AppDataSource.getRepository(Marker);

    // Query specific packet, ensure it belongs to current user
    const userPacket = await packetRepository.findOne({
      where: { id: packetId, userId },
    });

    if (!userPacket) {
      return res
        .status(404)
        .json(new PacketErrorResponseDto("Packet not found or access denied"));
    }

    const rawDays = await itineraryDayRepository.find({
      where: { packetId: packetId.toString() },
      order: { sortOrder: "ASC" },
    });
    const itineraryDays = sortDays(rawDays);
    const itineraryDaysIds = itineraryDays.map((day) => day.id);

    const markers =
      itineraryDaysIds.length > 0
        ? await markerRepository.find({
            where: { dayId: In(itineraryDaysIds) },
            order: { sortOrder: "ASC" },
          })
        : [];

    userPacket.itineraryDays = itineraryDays.map((itineraryDay) => ({
      ...itineraryDay,
      markers: markers.filter((marker) => marker.dayId === itineraryDay.id),
    }));

    const [contacts, originalCreator] = await Promise.all([
      loadCreatorContacts([userPacket.id]),
      loadOriginalCreator(userPacket.id, userId),
    ]);
    res.json(
      new PacketSingleResponseDto(
        { ...userPacket, creatorContact: contacts.get(userPacket.id) || "", originalCreator },
        "Packet details retrieved successfully"
      )
    );
  } catch (error) {
    console.error("Error fetching packet details:", error);
    res
      .status(500)
      .json(
        new PacketErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// POST /api/packets - Create new packet
router.post(
  "/",
  validationMiddleware(CreatePacketDto),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.sub;
      if (!userId) {
        return res
          .status(401)
          .json(new PacketErrorResponseDto("User not authenticated"));
      }

      const { name, description, currencyCode, coverImgUrl, isPublic, itineraryDays = [] } = req.body;

      const allMarker: any[] = [];

      const itineraryDaysInfo = (itineraryDays as ItineraryDayDto[]).map((day: ItineraryDayDto) => {
        const dayId = uuidV4();
        day.markers?.forEach((marker: MarkerDto, index: number) => {
          allMarker.push({
            id: uuidV4(),
            title: marker.title,
            description: marker.description || null,
            type: marker.type,
            lng: marker.location?.lng,
            lat: marker.location?.lat,
            dayId,
            sortOrder: index,
            userId,
          });
        });

        return {
          id: dayId,
          day: day.day,
          dayText: day.dayText,
          description: day.description || null,
        };
      });

      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      let savedPacket: Packet;
      try {
        const packetRepository = queryRunner.manager.getRepository(Packet);
        const itineraryDayRepository = queryRunner.manager.getRepository(ItineraryDay);
        const markerRepository = queryRunner.manager.getRepository(Marker);

        const newPacket = packetRepository.create({
          name,
          userId,
          description: description || null,
          // Routes have no price: access is either free or Code-Gated
          cost: "0.00",
          currencyCode: currencyCode || "CNY",
          coverImgUrl: coverImgUrl || null,
          isPublic: typeof isPublic === "boolean" ? isPublic : false,
        });

        savedPacket = await packetRepository.save(newPacket);

        if (!_.isEmpty(itineraryDaysInfo)) {
          const daysToSave = itineraryDayRepository.create(
            itineraryDaysInfo.map((day: any, index: number) => ({
              id: day.id,
              name: day.dayText || `Day ${index + 1}`,
              dayNumber: (index + 1).toString(),
              sortOrder: index,
              description: day.description,
              packetId: savedPacket.id.toString(),
            }))
          );
          await itineraryDayRepository.save(daysToSave);
        }

        if (!_.isEmpty(allMarker)) {
          const markersToSave = markerRepository.create(
            allMarker.map((marker: any) => ({
              ...marker,
              packetId: savedPacket.id.toString(),
              userId,
            }))
          );
          await markerRepository.save(markersToSave);
        }

        await queryRunner.commitTransaction();
        await rewardReferralIfQualified(req);
      } catch (txError) {
        await queryRunner.rollbackTransaction();
        throw txError;
      } finally {
        await queryRunner.release();
      }

      res
        .status(201)
        .json(
          new PacketSingleResponseDto(
            savedPacket,
            "Packet created successfully"
          )
        );
    } catch (error) {
      console.error("Error creating packet:", error);
      res
        .status(500)
        .json(
          new PacketErrorResponseDto(
            "Internal server error",
            process.env.NODE_ENV === "development" ? error : undefined
          )
        );
    }
  }
);

// POST /api/packets/clone/:shareCode - Fork/Clone a shared packet into current user's trips
router.post("/clone/:shareCode", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const { shareCode } = req.params;

    if (!userId) {
      return res
        .status(401)
        .json(new PacketErrorResponseDto("User not authenticated"));
    }

    if (!shareCode) {
      return res
        .status(400)
        .json(new PacketErrorResponseDto("Share code is required"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);
    const sourcePacket = await packetRepository.findOne({
      where: { shareCode },
    });

    // Share links only ever expose free routes: Code-Gated content requires redeeming a code
    // An unlisted route's old link-only share no longer opens: only routes that are public and free do
    if (!sourcePacket || !isFreeSharePacket(sourcePacket)) {
      return res
        .status(404)
        .json(new PacketErrorResponseDto("Shared plan not found"));
    }

    const itineraryDayRepository = AppDataSource.getRepository(ItineraryDay);
    const markerRepository = AppDataSource.getRepository(Marker);

    const sourceDays = sortDays(
      await itineraryDayRepository.find({
        where: { packetId: sourcePacket.id.toString() },
        order: { sortOrder: "ASC" },
      })
    );
    const sourceDayIds = sourceDays.map((d) => d.id);
    const sourceMarkers =
      sourceDayIds.length > 0
        ? await markerRepository.find({
            where: { dayId: In(sourceDayIds) },
            order: { sortOrder: "ASC" },
          })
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
          // Keep the creator's title: an English "(Copy)" suffix leaked to readers once the copy was
          // shared. Copies are marked in the list instead (copiedFrom), and renamed before publishing.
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
    } catch (txError) {
      await queryRunner.rollbackTransaction();
      throw txError;
    } finally {
      await queryRunner.release();
    }

    await recordCloneLog({
      userId,
      sourcePacketId: sourcePacket.id,
      sourcePacketName: sourcePacket.name,
      clonedPacketId: clonedPacket.id,
      clonedPacketName: clonedPacket.name,
      sourceType: "shared",
    });

    res.status(201).json(
      new PacketSingleResponseDto(
        clonedPacket,
        "Shared plan cloned to your trips successfully"
      )
    );
  } catch (error) {
    console.error("Error cloning shared packet:", error);
    res
      .status(500)
      .json(
        new PacketErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// PUT /api/packets/:id - Update packet
router.put(
  "/:id",
  validationMiddleware(UpdatePacketWithItineraryDto),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.sub;
      const packetId = parsePacketId(req.params.id);
      const { name, description, coverImgUrl, isPublic, itineraryDays = [] } = req.body;

      if (!userId) {
        return res
          .status(401)
          .json(new PacketErrorResponseDto("User not authenticated"));
      }

      if (packetId === null) {
        return res
          .status(400)
          .json(new PacketErrorResponseDto("Invalid packet ID"));
      }

      // Start database transaction for atomicity
      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        const packetRepository = queryRunner.manager.getRepository(Packet);
        const itineraryDayRepository = queryRunner.manager.getRepository(ItineraryDay);
        const markerRepository = queryRunner.manager.getRepository(Marker);

        // 1. Verify packet belongs to current user
        const existingPacket = await packetRepository.findOne({
          where: { id: packetId, userId },
        });

        if (!existingPacket) {
          await queryRunner.rollbackTransaction();
          return res
            .status(404)
            .json(
              new PacketErrorResponseDto("Packet not found or access denied")
            );
        }

        // 2. Update packet basic info
        Object.assign(existingPacket, {
          name,
          description: description || null,
          // cost is deliberately not writable here: clearing it would unlock legacy priced listings
          ...(coverImgUrl !== undefined ? { coverImgUrl } : {}),
          // A route an admin took down stays private whatever the editor sends
          ...(typeof isPublic === "boolean" && !isAdminDisabled(existingPacket) ? { isPublic } : {}),
        });
        const updatedPacket = await packetRepository.save(existingPacket);

        // 3. Get existing itinerary days and markers owned by this packet
        const existingItineraryDays = await itineraryDayRepository.find({
          where: { packetId: packetId.toString() },
        });
        const existingDayMap = new Map(existingItineraryDays.map((day) => [day.id, day]));
        const existingItineraryDayIds = existingItineraryDays.map((day) => day.id);
        const existingMarkers =
          existingItineraryDayIds.length > 0
            ? await markerRepository.find({
                where: { dayId: In(existingItineraryDayIds) },
              })
            : [];
        const existingMarkerMap = new Map(existingMarkers.map((marker) => [marker.id, marker]));

        // 4. Process itinerary days and markers (IDOR protection: only reuse IDs owned by this packet)
        const allMarkers: any[] = [];
        const processedItineraryDays: any[] = [];
        const incomingItineraryDayIds = new Set<string>();
        const incomingMarkerIds = new Set<string>();

        (itineraryDays as ItineraryDayDto[]).forEach((day: ItineraryDayDto, dayIndex: number) => {
          const dayId =
            day.id && existingDayMap.has(day.id) && !incomingItineraryDayIds.has(day.id)
              ? day.id
              : uuidV4();
          incomingItineraryDayIds.add(dayId);

          day.markers?.forEach((marker: MarkerDto, markerIndex: number) => {
            const markerId =
              marker.id && existingMarkerMap.has(marker.id) && !incomingMarkerIds.has(marker.id)
                ? marker.id
                : uuidV4();
            incomingMarkerIds.add(markerId);

            allMarkers.push({
              id: markerId,
              title: marker.title,
              description: marker.description || null,
              type: marker.type,
              lng: marker.location?.lng,
              lat: marker.location?.lat,
              sortOrder: markerIndex,
              dayId,
              packetId: packetId.toString(),
              userId,
            });
          });

          processedItineraryDays.push({
            id: dayId,
            name: day.dayText || (day as any).name || `Day ${dayIndex + 1}`,
            dayNumber: (dayIndex + 1).toString(),
            sortOrder: dayIndex,
            description: day.description || null,
            packetId: packetId.toString(),
          });
        });

        // 5. Delete markers that are no longer in the incoming data
        const markersToDelete = existingMarkers.filter(
          (marker) => !incomingMarkerIds.has(marker.id)
        );
        if (markersToDelete.length > 0) {
          await markerRepository.remove(markersToDelete);
        }

        // 6. Delete itinerary days that are no longer in the incoming data
        const itineraryDaysToDelete = existingItineraryDays.filter(
          (day) => !incomingItineraryDayIds.has(day.id)
        );
        if (itineraryDaysToDelete.length > 0) {
          await itineraryDayRepository.remove(itineraryDaysToDelete);
        }

        // 7. Batch upsert itinerary days
        if (processedItineraryDays.length > 0) {
          const daysToSave: ItineraryDay[] = processedItineraryDays.map((dayData) => {
            const existingDay = existingDayMap.get(dayData.id);
            if (existingDay) {
              Object.assign(existingDay, dayData);
              return existingDay;
            }
            return itineraryDayRepository.create(dayData as Partial<ItineraryDay>);
          });
          await itineraryDayRepository.save(daysToSave);
        }

        // 8. Batch upsert markers
        if (allMarkers.length > 0) {
          const markersToSave: Marker[] = allMarkers.map((markerData) => {
            const existingMarker = existingMarkerMap.get(markerData.id);
            if (existingMarker) {
              Object.assign(existingMarker, markerData);
              return existingMarker;
            }
            return markerRepository.create(markerData as Partial<Marker>);
          });
          await markerRepository.save(markersToSave);
        }

        // Commit transaction
        await queryRunner.commitTransaction();
        await rewardReferralIfQualified(req);

        res.json(
          new PacketSingleResponseDto(
            updatedPacket,
            "Packet updated successfully"
          )
        );
      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error("Error updating packet:", error);
      res
        .status(500)
        .json(
          new PacketErrorResponseDto(
            "Internal server error",
            process.env.NODE_ENV === "development" ? error : undefined
          )
        );
    }
  }
);

// PATCH /api/packets/:id/publish — Creator visibility & Code-Gated access settings
router.patch("/:id/publish", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parsePacketId(req.params.id);
    if (!userId) {
      return res.status(401).json(new PacketErrorResponseDto("User not authenticated"));
    }
    if (packetId === null) {
      return res.status(400).json(new PacketErrorResponseDto("Invalid packet ID"));
    }

    const { name, isPublic, publishMode, description, coverImgUrl, creatorContact, creatorName, cost } = req.body as {
      name?: string;
      isPublic?: boolean;
      cost?: string | number;
      publishMode?: "private" | "free" | "code_gated";
      description?: string;
      coverImgUrl?: string;
      creatorContact?: string;
      creatorName?: string;
    };

    const packetRepository = AppDataSource.getRepository(Packet);
    const packet = await packetRepository.findOne({ where: { id: packetId, userId } });
    if (!packet) {
      return res.status(404).json(new PacketErrorResponseDto("Packet not found or access denied"));
    }
    if (isAdminDisabled(packet) && (publishMode !== undefined || typeof isPublic === "boolean")) {
      return res.status(403).json(ROUTE_DISABLED_BODY);
    }

    // Work out the access this request asks for, so the cooldown can be checked before anything changes
    let targetMode: AccessMode | null = null;
    if (publishMode === "code_gated" || publishMode === "free" || publishMode === "private") {
      targetMode = publishMode;
    } else if (typeof isPublic === "boolean") {
      const wasLocked =
        packet.shareType === "code_gated" || Number(packet.cost) > 0 || Number(cost) > 0;
      targetMode = !isPublic ? "private" : wasLocked ? "code_gated" : "free";
    }
    const accessChanges = targetMode !== null && targetMode !== getAccessMode(packet);
    // Going back to private is always allowed; any other change waits out the cooldown
    if (accessChanges && targetMode !== "private") {
      const retryAt = shareModeCooldownEndsAt(packet);
      if (retryAt) {
        return res.status(429).json({
          success: false,
          code: "SHARE_MODE_COOLDOWN",
          retryAt: retryAt.toISOString(),
          message: "Sharing settings can be changed again later",
        });
      }
      packet.shareModeChangedAt = new Date();
    }

    if (publishMode === "code_gated") {
      packet.isPublic = true;
      packet.shareType = "code_gated";
      packet.cost = "0.00";
    } else if (publishMode === "free") {
      packet.isPublic = true;
      packet.shareType = "free";
      packet.cost = "0.00";
    } else if (publishMode === "private") {
      packet.isPublic = false;
      packet.shareType = "private";
      packet.cost = "0.00";
    } else if (typeof isPublic === "boolean") {
      // Clients that predate publishMode: a priced route must stay locked, never become free
      const wasLocked =
        packet.shareType === "code_gated" || Number(packet.cost) > 0 || Number(cost) > 0;
      packet.isPublic = isPublic;
      packet.shareType = !isPublic ? "private" : wasLocked ? "code_gated" : "free";
      packet.cost = "0.00";
    }

    if (typeof name === "string") {
      // Lets the share dialog rename a copied route before it is published; empty keeps the old title
      const trimmed = name.trim().slice(0, 255);
      if (trimmed) packet.name = trimmed;
    }
    if (typeof description === "string") {
      packet.description = description;
    }
    if (coverImgUrl !== undefined) {
      packet.coverImgUrl = coverImgUrl || "";
    }

    const saved = await packetRepository.save(packet);
    await rewardReferralIfQualified(req);

    if (typeof creatorContact === "string") {
      await ensureCreatorTables();
      await AppDataSource.query(
        `INSERT INTO packet_contacts (packet_id, user_id, contact_info, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (packet_id) DO UPDATE SET
           contact_info = EXCLUDED.contact_info,
           updated_at = NOW()`,
        [packetId, userId, sanitizeContact(creatorContact)]
      );
    }
    if (typeof creatorName === "string" && creatorName.trim()) {
      await ensureCreatorTables();
      await AppDataSource.query(
        `INSERT INTO creator_profiles (user_id, display_name, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
        [userId, creatorName.trim().slice(0, 80)]
      );
    }

    const contacts = await loadCreatorContacts([saved.id]);
    res.json(
      new PacketSingleResponseDto(
        { ...saved, creatorContact: contacts.get(saved.id) || "" },
        "Access settings updated successfully"
      )
    );
  } catch (error) {
    console.error("Error updating packet access settings:", error);
    res.status(500).json(new PacketErrorResponseDto("Internal server error"));
  }
});

// DELETE /api/packets/:id - Delete packet
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parsePacketId(req.params.id);

    if (!userId) {
      return res
        .status(401)
        .json(new PacketErrorResponseDto("User not authenticated"));
    }

    if (packetId === null) {
      return res
        .status(400)
        .json(new PacketErrorResponseDto("Invalid packet ID"));
    }

    const queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const packetRepository = queryRunner.manager.getRepository(Packet);
      const itineraryDayRepository = queryRunner.manager.getRepository(ItineraryDay);
      const markerRepository = queryRunner.manager.getRepository(Marker);
      const shareAccessRepository = queryRunner.manager.getRepository(PacketShareAccess);

      const existingPacket = await packetRepository.findOne({
        where: { id: packetId, userId },
      });

      if (!existingPacket) {
        await queryRunner.rollbackTransaction();
        return res
          .status(404)
          .json(new PacketErrorResponseDto("Packet not found or access denied"));
      }

      const itineraryDays = await itineraryDayRepository.find({
        where: { packetId: packetId.toString() },
      });

      if (itineraryDays.length > 0) {
        const itineraryDayIds = itineraryDays.map((day) => day.id);
        const markers = await markerRepository.find({
          where: { dayId: In(itineraryDayIds) },
        });

        if (markers.length > 0) {
          await markerRepository.remove(markers);
        }

        await itineraryDayRepository.remove(itineraryDays);
      }

      // Clean up share access logs to prevent FK constraint failures
      await shareAccessRepository.delete({ packetId: existingPacket.id });
      // Readers' "been here" stamps mean nothing without the route
      await queryRunner.manager.query(`DELETE FROM route_stamps WHERE packet_id = $1`, [existingPacket.id]);

      await packetRepository.remove(existingPacket);

      await queryRunner.commitTransaction();

      res.json({
        success: true,
        message: "Packet and related data deleted successfully",
      });
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  } catch (error) {
    console.error("Error deleting packet:", error);
    res
      .status(500)
      .json(
        new PacketErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// POST /api/packets/with-itinerary - Create packet with itinerary data
router.post(
  "/with-itinerary",
  validationMiddleware(CreatePacketWithItineraryDto),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.sub;
      const { name, description, cost, currencyCode, itinerary } = req.body;

      if (!userId) {
        return res
          .status(401)
          .json(new PacketErrorResponseDto("User not authenticated"));
      }

      // Start database transaction
      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        // 1. Create Packet
        const packetRepository = queryRunner.manager.getRepository(Packet);
        const newPacket = packetRepository.create({
          name,
          userId,
          description: description || null,
          cost: cost || null,
          currencyCode: currencyCode || "USD",
        });
        const savedPacket = await packetRepository.save(newPacket);

        // 2. Create ItineraryDays and Markers
        const itineraryDayRepository =
          queryRunner.manager.getRepository(ItineraryDay);
        const markerRepository = queryRunner.manager.getRepository(Marker);

        const createdItineraryDays = [];

        for (let dayIndex = 0; dayIndex < itinerary.length; dayIndex++) {
          const dayData = itinerary[dayIndex];

          // Create ItineraryDay
          const itineraryDay = itineraryDayRepository.create({
            id: uuidV4(),
            name: dayData.dayText || `Day ${dayIndex + 1}`,
            packetId: savedPacket.id.toString(),
            dayNumber: dayData.day || (dayIndex + 1).toString(),
            sortOrder: dayIndex,
            description: dayData.description || null,
          });
          const savedItineraryDay = await itineraryDayRepository.save(
            itineraryDay
          );

          // Create Markers for this day (supports both `markers` from DTO and legacy `tracks`)
          const items = Array.isArray(dayData.markers)
            ? dayData.markers
            : Array.isArray(dayData.tracks)
            ? dayData.tracks
            : [];
          const markersToCreate = items.map((track: any, trackIndex: number) =>
            markerRepository.create({
              id: uuidV4(),
              title: track.title,
              lng: track.location?.lng ?? track.lng,
              lat: track.location?.lat ?? track.lat,
              packetId: savedPacket.id.toString(),
              userId,
              description: track.description || null,
              dayId: savedItineraryDay.id,
              type: track.type,
              sortOrder: trackIndex,
            })
          );
          const dayMarkers =
            markersToCreate.length > 0
              ? await markerRepository.save(markersToCreate)
              : [];

          savedItineraryDay.markers = dayMarkers;
          createdItineraryDays.push(savedItineraryDay);
        }

        // Commit transaction
        await queryRunner.commitTransaction();

        // Build response data
        const responsePacket = {
          ...savedPacket,
          itineraryDays: createdItineraryDays,
        };

        res.status(201).json({
          success: true,
          data: new PacketWithItineraryResponseDto(responsePacket),
          message: "Packet and itinerary created successfully",
        });
      } catch (error) {
        // Rollback transaction
        await queryRunner.rollbackTransaction();
        throw error;
      } finally {
        // Release query runner
        await queryRunner.release();
      }
    } catch (error) {
      console.error("Error creating packet and itinerary:", error);
      res
        .status(500)
        .json(
          new PacketErrorResponseDto(
            "Internal server error",
            process.env.NODE_ENV === "development" ? error : undefined
          )
        );
    }
  }
);

// GET /api/packets/:id/with-itinerary - Get packet with complete itinerary data
router.get("/:id/with-itinerary", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseInt(req.params.id);

    if (!userId) {
      return res
        .status(401)
        .json(new PacketErrorResponseDto("User not authenticated"));
    }

    if (isNaN(packetId)) {
      return res
        .status(400)
        .json(new PacketErrorResponseDto("Invalid packet ID"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);
    const itineraryDayRepository = AppDataSource.getRepository(ItineraryDay);
    const markerRepository = AppDataSource.getRepository(Marker);

    // Query packet
    const packet = await packetRepository.findOne({
      where: { id: packetId, userId },
    });

    if (!packet) {
      return res
        .status(404)
        .json(new PacketErrorResponseDto("Packet not found or access denied"));
    }

    // Query itinerary days & batch-load markers (eliminates N+1)
    const rawDays = await itineraryDayRepository.find({
      where: { packetId: packetId.toString() },
      order: { sortOrder: "ASC" },
    });
    const itineraryDays = sortDays(rawDays);

    if (itineraryDays.length > 0) {
      const dayIds = itineraryDays.map((d) => d.id);
      const allMarkers = await markerRepository.find({
        where: { dayId: In(dayIds) },
        order: { sortOrder: "ASC" },
      });
      itineraryDays.forEach((day) => {
        day.markers = allMarkers.filter((m) => m.dayId === day.id);
      });
    }

    const responsePacket = {
      ...packet,
      itineraryDays,
    };

    res.json({
      success: true,
      data: new PacketWithItineraryResponseDto(responsePacket),
      message: "Packet and itinerary details retrieved successfully",
    });
  } catch (error) {
    console.error("Error fetching packet and itinerary details:", error);
    res
      .status(500)
      .json(
        new PacketErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// Helper function to generate cryptographically secure share code
function generateShareCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Exclude confusing characters
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return result;
}

// POST /api/packets/:id/share - Enable sharing for a packet
router.post(
  "/:id/share",
  validationMiddleware(CreateShareDto),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.sub;
      const packetId = parsePacketId(req.params.id);
      const { shareType } = req.body;

      if (!userId) {
        return res
          .status(401)
          .json(new ShareErrorResponseDto("User not authenticated"));
      }

      if (packetId === null) {
        return res
          .status(400)
          .json(new ShareErrorResponseDto("Invalid packet ID"));
      }

      const packetRepository = AppDataSource.getRepository(Packet);

      // Verify packet belongs to current user
      const packet = await packetRepository.findOne({
        where: { id: packetId, userId },
      });

      if (!packet) {
        return res
          .status(404)
          .json(
            new ShareErrorResponseDto("Packet not found or access denied")
          );
      }

      if (isAdminDisabled(packet)) {
        return res.status(403).json(ROUTE_DISABLED_BODY);
      }

      // A free share link would expose the full content of a Code-Gated route
      if (isCodeGatedPacket(packet)) {
        return res
          .status(409)
          .json(new ShareErrorResponseDto("Code-Gated routes cannot have a free share link"));
      }

      // Link-only sharing is gone: a private route has no share link, publish it as free first
      if (!packet.isPublic) {
        return res
          .status(409)
          .json(new ShareErrorResponseDto("Only public free routes can have a share link"));
      }

      // Preserve existing shareCode & shareViews if already shared
      if (!packet.shareCode) {
        let shareCode = generateShareCode();
        let attempts = 0;

        while (attempts < 10) {
          const existingPacket = await packetRepository.findOne({
            where: { shareCode },
          });

          if (!existingPacket) {
            break;
          }

          shareCode = generateShareCode();
          attempts++;
        }

        if (attempts >= 10) {
          return res
            .status(500)
            .json(new ShareErrorResponseDto("Failed to generate unique share code"));
        }

        packet.shareCode = shareCode;
        packet.shareEnabledAt = new Date();
        packet.shareViews = packet.shareViews || 0;
      }

      packet.shareType = shareType;
      await packetRepository.save(packet);
      await rewardReferralIfQualified(req);

      // Get base URL from request headers
      const protocol = req.headers['x-forwarded-proto'] || 'https';
      const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3331';
      const baseUrl = `${protocol}://${host}`;

      res.json(
        new ShareResponseDto(
          packet,
          "Sharing enabled successfully",
          baseUrl
        )
      );
    } catch (error) {
      console.error("Error enabling sharing:", error);
      res
        .status(500)
        .json(
          new ShareErrorResponseDto(
            "Internal server error",
            process.env.NODE_ENV === "development" ? error : undefined
          )
        );
    }
  }
);

// DELETE /api/packets/:id/share - Disable sharing for a packet
router.delete("/:id/share", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseInt(req.params.id);

    if (!userId) {
      return res
        .status(401)
        .json(new ShareErrorResponseDto("User not authenticated"));
    }

    if (isNaN(packetId)) {
      return res
        .status(400)
        .json(new ShareErrorResponseDto("Invalid packet ID"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);

    // Verify packet belongs to current user
    const packet = await packetRepository.findOne({
      where: { id: packetId, userId },
    });

    if (!packet) {
      return res
        .status(404)
        .json(
          new ShareErrorResponseDto("Packet not found or access denied")
        );
    }

    if (!packet.shareCode) {
      return res
        .status(400)
        .json(new ShareErrorResponseDto("Packet is not currently shared"));
    }

    // Disable sharing
    packet.shareCode = null;
    // Keep Code-Gated routes locked: resetting to private would leave a public listing unlocked
    if (packet.shareType !== "code_gated") packet.shareType = "private";
    packet.shareEnabledAt = null;

    await packetRepository.save(packet);

    res.json({
      success: true,
      message: "Sharing disabled successfully",
    });
  } catch (error) {
    console.error("Error disabling sharing:", error);
    res
      .status(500)
      .json(
        new ShareErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

// GET /api/packets/:id/share/stats - Get sharing statistics
router.get("/:id/share/stats", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const packetId = parseInt(req.params.id);

    if (!userId) {
      return res
        .status(401)
        .json(new ShareErrorResponseDto("User not authenticated"));
    }

    if (isNaN(packetId)) {
      return res
        .status(400)
        .json(new ShareErrorResponseDto("Invalid packet ID"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);
    const shareAccessRepository = AppDataSource.getRepository(PacketShareAccess);

    // Verify packet belongs to current user
    const packet = await packetRepository.findOne({
      where: { id: packetId, userId },
    });

    if (!packet) {
      return res
        .status(404)
        .json(
          new ShareErrorResponseDto("Packet not found or access denied")
        );
    }

    if (!packet.shareCode) {
      return res
        .status(400)
        .json(new ShareErrorResponseDto("Packet is not currently shared"));
    }

    // Get recent access logs
    const recentAccess = await shareAccessRepository.find({
      where: { packetId: packet.id },
      order: { accessedAt: "DESC" },
      take: 10,
    });

    const stats = {
      views: packet.shareViews || 0,
      shareCode: packet.shareCode,
      shareType: packet.shareType,
      shareEnabledAt: packet.shareEnabledAt,
      recentAccess: recentAccess.map(access => ({
        accessedAt: access.accessedAt,
        accessType: access.accessType,
      })),
    };

    res.json({
      success: true,
      data: stats,
      message: "Share statistics retrieved successfully",
    });
  } catch (error) {
    console.error("Error fetching share statistics:", error);
    res
      .status(500)
      .json(
        new ShareErrorResponseDto(
          "Internal server error",
          process.env.NODE_ENV === "development" ? error : undefined
        )
      );
  }
});

export default router;
