import { createHash, randomUUID } from "crypto";
import { Router, Request, Response } from "express";
import { list, put } from "@vercel/blob";

const router: Router = Router();

// The client shrinks photos to about 700 KB first; this only stops callers that skip that step
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
// Storage is billed, so one account cannot fill it without limit
const MAX_PHOTOS_PER_USER = 500;

// Vercel sets one of these when a Blob store is connected to the project
const isPhotoStorageEnabled = () =>
  Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.VERCEL && process.env.BLOB_STORE_ID));

/** Trust the bytes, not the type the caller claims. */
const detectImageType = (bytes: Buffer): { contentType: string; extension: string } | null => {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { contentType: "image/png", extension: "png" };
  }
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
};

// GET /api/uploads/config — whether the client should offer photo uploads at all
router.get("/config", (_req: Request, res: Response) => {
  res.json({ success: true, data: { enabled: isPhotoStorageEnabled() } });
});

// POST /api/uploads/photos — body: { image: "data:image/jpeg;base64,..." }, returns the public URL
router.post("/photos", async (req: Request, res: Response) => {
  const userId = req.user?.sub;
  if (!userId) {
    return res.status(401).json({ success: false, message: "User not authenticated" });
  }
  if (!isPhotoStorageEnabled()) {
    return res
      .status(503)
      .json({ success: false, code: "UPLOADS_DISABLED", message: "Photo storage is not configured" });
  }

  const image = typeof req.body?.image === "string" ? req.body.image : "";
  const encoded = image.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/)?.[1];
  const bytes = encoded ? Buffer.from(encoded, "base64") : null;
  const type = bytes && detectImageType(bytes);
  if (!bytes || !type) {
    return res.status(400).json({ success: false, code: "INVALID_IMAGE", message: "Unsupported image" });
  }
  if (bytes.length > MAX_PHOTO_BYTES) {
    return res.status(413).json({ success: false, code: "IMAGE_TOO_LARGE", message: "Image is too large" });
  }

  try {
    // Photo addresses are public, so they carry a hash instead of the account id
    const folder = `trip-photos/${createHash("sha256").update(userId).digest("hex").slice(0, 24)}/`;
    const { blobs } = await list({ prefix: folder, limit: MAX_PHOTOS_PER_USER });
    if (blobs.length >= MAX_PHOTOS_PER_USER) {
      return res.status(409).json({ success: false, code: "PHOTO_LIMIT", message: "Photo limit reached" });
    }

    const { url } = await put(`${folder}${randomUUID()}.${type.extension}`, bytes, {
      access: "public",
      contentType: type.contentType,
      cacheControlMaxAge: 365 * 24 * 60 * 60,
    });
    res.status(201).json({ success: true, data: { url } });
  } catch (error) {
    console.error("Photo upload failed:", error);
    res.status(502).json({ success: false, code: "UPLOAD_FAILED", message: "Could not store the photo" });
  }
});

export default router;
