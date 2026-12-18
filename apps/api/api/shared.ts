import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { isCodeGatedPacket, isFreeSharePacket } from "../lib/access";
import { loadCreatorRefs } from "../lib/creators";
import { Packet } from "../lib/entities/Packet";
import { ItineraryDay } from "../lib/entities/ItineraryDay";
import { Marker } from "../lib/entities/Marker";
import { PacketShareAccess } from "../lib/entities/PacketShareAccess";
import {
  SharedContentResponseDto,
  ShareErrorResponseDto,
} from "../lib/dto/share.dto";
import { In } from "typeorm";

const router: ExpressRouter = Router();

// GET /api/shared/:shareCode - Access shared content by share code
router.get("/:shareCode", async (req: Request, res: Response) => {
  try {
    const shareCode = req.params.shareCode;

    if (!shareCode) {
      return res
        .status(400)
        .json(new ShareErrorResponseDto("Share code is required"));
    }

    const packetRepository = AppDataSource.getRepository(Packet);
    const itineraryDayRepository = AppDataSource.getRepository(ItineraryDay);
    const markerRepository = AppDataSource.getRepository(Marker);
    const shareAccessRepository = AppDataSource.getRepository(PacketShareAccess);

    // Find packet by share code
    const packet = await packetRepository.findOne({
      where: { shareCode },
    });

    if (!packet) {
      return res
        .status(404)
        .json(new ShareErrorResponseDto("Shared content not found"));
    }

    // Check if sharing is enabled
    if (packet.shareType === "private" || !packet.shareCode) {
      return res
        .status(404)
        .json(new ShareErrorResponseDto("Shared content not found"));
    }

    // Code-Gated routes never expose content through a share link: point the client at the locked page
    if (isCodeGatedPacket(packet)) {
      return res.status(403).json({
        success: false,
        code: "CODE_GATED",
        packetId: packet.id,
        message: "This route requires an access code",
      });
    }

    // Only a public free route opens through its link; an unlisted (old link-only) route counts as private
    if (isFreeSharePacket(packet)) {
      // Get complete itinerary data sorted properly (sortOrder, then numeric dayNumber)
      const itineraryDays = await itineraryDayRepository.find({
        where: { packetId: packet.id.toString() },
        order: { sortOrder: "ASC" },
      });
      itineraryDays.sort((a, b) => {
        if ((a.sortOrder ?? 0) !== (b.sortOrder ?? 0)) {
          return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
        }
        return (parseInt(a.dayNumber || "0", 10) || 0) - (parseInt(b.dayNumber || "0", 10) || 0);
      });

      // Get all markers for these itinerary days
      if (itineraryDays.length > 0) {
        const itineraryDayIds = itineraryDays.map((day) => day.id);
        const markers = await markerRepository.find({
          where: { dayId: In(itineraryDayIds) },
          order: { sortOrder: "ASC" },
        });

        // Attach markers to each day (coerce to String to handle PG numeric/text differences)
        itineraryDays.forEach((day) => {
          day.markers = markers.filter((marker) => String(marker.dayId) === String(day.id));
        });
      }

      // Attach itinerary data to packet
      packet.itineraryDays = itineraryDays;

      // Atomically increment view count
      await packetRepository.increment({ id: packet.id }, "shareViews", 1);
      packet.shareViews = (packet.shareViews || 0) + 1;

      // Log the access safely (never fail the response if IP format or logging fails)
      try {
        const rawIp = (req.ip || req.socket.remoteAddress || "").split(",")[0].trim();
        const validIp = /^[0-9a-fA-F:.]+$/.test(rawIp) ? rawIp : null;
        const accessLog = shareAccessRepository.create({
          packetId: packet.id,
          shareCode: shareCode,
          visitorIp: validIp,
          visitorUserId: null,
          accessType: "view",
          userAgent: req.headers["user-agent"] || null,
        });
        await shareAccessRepository.save(accessLog);
      } catch (logErr) {
        console.warn("Failed to log share access:", logErr);
      }

      const creator = (await loadCreatorRefs([packet.userId])).get(packet.userId) || null;
      return res.json(
        new SharedContentResponseDto(
          packet,
          "Shared content retrieved successfully",
          creator
        )
      );
    }

    return res
      .status(404)
      .json(new ShareErrorResponseDto("Shared content not found"));
  } catch (error) {
    console.error("Error accessing shared content:", error);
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