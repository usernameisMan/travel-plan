import "reflect-metadata";
import "dotenv/config";
import crypto from "crypto";
import express, { Express } from "express";
import { checkJwt, handleAuthError, extractUser } from "./middleware/auth";
import { requestLoggingMiddleware, errorLoggingMiddleware } from "./middleware/logging";
import packetsRouter from "./packets";
import sharedRouter from "./shared";
import aiRouter from "./ai";
import routeRouter from "./route";
import placesRouter from "./places";
import uploadsRouter from "./uploads";
import { marketplacePublicRouter, marketplaceAuthRouter } from "./marketplace";
import { creatorPublicRouter, creatorAuthRouter } from "./creator";
import grantsRouter from "./grants";
import { trackUserAccount } from "../lib/user-accounts";
import { initializeDatabase } from "../lib/data-source";

const app: Express = express();

// Initialize database connection (non-fatal — routes handle DB not being ready)
initializeDatabase().catch((error) => {
  console.error("Database initialization failed:", error);
});

// Body parsing middleware — limit raised to handle base64 image payloads; preserve rawBody for webhook HMAC verification
app.use(
  express.json({
    limit: "10mb",
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Request logging middleware - must be before other middleware
app.use(requestLoggingMiddleware);

// CORS configuration
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Credentials", "true");

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  next();
});

app.get("/", (req, res) => res.send("Express on Vercel with TypeORM!"));

// 临时接口：迁移时导出环境变量，用完请删除
const ENV_EXPORT_PASSWORD_SHA256 =
  "c1a8952ddea14c88f7e64cc18a84f848ed8d852097f034a63f713ec9e016cff4";
const ENV_EXPORT_KEYS = [
  "CREEM_WEBHOOK_SECRET",
  "CREEM_API_KEY",
  "QINIU_DOMAIN",
  "QINIU_BUCKET",
  "QINIU_SECRET_KEY",
  "QINIU_ACCESS_KEY",
  "DATABASE_URL",
  "OPENAI_API_KEY",
  "AI_MODEL",
  "AMAP_MAPS_API_KEY",
  "OPENAI_BASE_URL",
];
app.get("/api/_internal/env-export", (req, res) => {
  const provided = String(req.header("x-admin-password") || "");
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = Buffer.from(ENV_EXPORT_PASSWORD_SHA256, "hex");
  if (
    providedHash.length !== expectedHash.length ||
    !crypto.timingSafeEqual(providedHash, expectedHash)
  ) {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  const env: Record<string, string | null> = {};
  for (const key of ENV_EXPORT_KEYS) {
    env[key] = process.env[key] ?? null;
  }
  return res.json({ success: true, env });
});

// Ensure database is initialized before handling DB-backed routes (prevents cold-start 500s)
const ensureDbReady: express.RequestHandler = async (_req, res, next) => {
  try {
    await initializeDatabase(3, 1500);
    next();
  } catch (error) {
    console.error("Database unavailable:", error);
    res.status(503).json({
      success: false,
      message: "Database temporarily unavailable, please retry",
    });
  }
};

// Register shared routes (no authentication required)
app.use("/api/shared", ensureDbReady, sharedRouter);

// Register public marketplace routes (browse & detail with optional auth)
app.use("/api/marketplace", ensureDbReady, marketplacePublicRouter);

// Register public creator/review/webhook routes
app.use("/api", ensureDbReady, creatorPublicRouter);

// Register Gaode transit routing route
app.use("/api/route", routeRouter);

// Apply Auth0 middleware to authenticated routes
app.use(checkJwt);
app.use(extractUser); // Extract user information
app.use(handleAuthError);
// Gives every signed-in user a username, so creators can find them
app.use(trackUserAccount);

// Register authenticated marketplace routes (favorite, acquire, clone, library)
app.use("/api/marketplace", ensureDbReady, marketplaceAuthRouter);

// Register authenticated creator/credits/redeem/review routes
app.use("/api", ensureDbReady, creatorAuthRouter);

// Usernames, friends and access granted directly by a creator
app.use("/api", ensureDbReady, grantsRouter);

// Editor place search (Gaode input tips); signed-in only so the shared quota is not open to anyone
app.use("/api/places", placesRouter);

// Example route: demonstrate how to get user ID
app.get("/user/profile", (req, res) => {
  const userId = req.user?.sub;
  const userEmail = req.user?.email;
  const userName = req.user?.name;

  res.json({
    message: "User information retrieved successfully",
    userId,
    userEmail,
    userName,
  });
});

// Register packets routes (authentication required)
app.use("/api/packets", ensureDbReady, packetsRouter);

// Register photo upload routes (authentication required)
app.use("/api/uploads", uploadsRouter);

// Register AI routes (authentication required)
app.use("/api/ai", ensureDbReady, aiRouter);

// Error logging middleware - must be after all routes
app.use(errorLoggingMiddleware);

// Final JSON error fallback
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (res.headersSent) return;
  res.status(err?.status || 500).json({
    success: false,
    message: err?.status && err.status < 500 ? err.message : "Internal server error",
  });
});

if (!process.env.VERCEL && require.main === module) {
  app.listen(3000, () => console.log("Server ready on port 3000 with TypeORM."));
}

export default app;
