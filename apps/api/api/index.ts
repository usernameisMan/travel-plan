import "reflect-metadata";
import "dotenv/config";
import express, { Express } from "express";
import { checkSignedIn, handleAuthError, extractUser } from "./middleware/auth";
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
import feedbackRouter from "./feedback";
import referralsRouter from "./referrals";
import stampsRouter from "./stamps";
import { announcementsPublicRouter, announcementsAuthRouter } from "./announcements";
import adminRouter from "./admin";
import wechatRouter from "./wechat";
import authRouter from "./auth";
import { trackUserAccount } from "../lib/user-accounts";
import { initializeDatabase } from "../lib/data-source";
import { ensureCreatorTables } from "../lib/creator-tables";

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

// Ensure database is initialized and all tables exist before handling DB-backed routes
// (prevents cold-start 500s and 503s on an empty database)
const ensureDbReady: express.RequestHandler = async (_req, res, next) => {
  try {
    await initializeDatabase(3, 1500);
    await ensureCreatorTables();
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

// The announcement on show; visitors see it too
app.use("/api/announcements", ensureDbReady, announcementsPublicRouter);

// Register public creator/review/webhook routes
app.use("/api", ensureDbReady, creatorPublicRouter);

// Register Gaode transit routing route
app.use("/api/route", routeRouter);

// Admin console: takes its own admin token (only POST /api/admin/session takes an Auth0 token),
// so it is registered before the global checkSignedIn
app.use("/api/admin", ensureDbReady, adminRouter);

// Sign-in for the WeChat mini program: hands out the session checkSignedIn accepts
app.use("/api/wechat", ensureDbReady, wechatRouter);

// The website's phone sign-in: hands out the same kind of session
app.use("/api/auth", ensureDbReady, authRouter);

// Everything below needs a signed-in user: an Auth0 token or our own session
app.use(checkSignedIn);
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

// User feedback: submit and list my own (admins handle it under /api/admin/feedback)
app.use("/api/feedback", ensureDbReady, feedbackRouter);

// Invite links: bind a new account to its inviter, and the inviter's own numbers
app.use("/api/referrals", ensureDbReady, referralsRouter);

// Mark an announcement version as read
app.use("/api/announcements", ensureDbReady, announcementsAuthRouter);

// "Been here" stamps a reader puts on the stops of a route
app.use("/api/stamps", ensureDbReady, stampsRouter);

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
  // 3331 keeps clear of other local projects that default to 3000; the web app runs on 3330
  const port = Number(process.env.PORT) || 3331;
  app.listen(port, () => console.log(`Server ready on port ${port} with TypeORM.`));
}

export default app;
