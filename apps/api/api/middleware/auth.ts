import { auth } from "express-oauth2-jwt-bearer";
import { Request, Response, NextFunction } from "express";

// Auth0 config
const auth0Config = {
  domain: process.env.AUTH0_DOMAIN || "dev-jm3p0fl7ukqun2o5.us.auth0.com",
  audience: process.env.AUTH0_AUDIENCE || "https://travel-plan-api",
};

// Extend Request interface to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        sub: string; // Auth0 user ID
        email?: string;
        name?: string;
        [key: string]: any;
      };
    }
  }
}

// Issuer of the Auth0 tokens checkJwt accepts; also where /userinfo lives
export const AUTH0_ISSUER = "https://dev-jm3p0fl7ukqun2o5.us.auth0.com/";

// JWT verification middleware
export const checkJwt = auth({
  audience: "https://travel-plan-api",
  issuerBaseURL: AUTH0_ISSUER,
  tokenSigningAlg: "RS256",
});

// Middleware to extract user information from verified JWT claims (avoids per-request /userinfo latency)
export const extractUser = async (req: Request, res: any, next: any) => {
  try {
    if (req.auth?.payload) {
      const payload = req.auth.payload as Record<string, any>;
      req.user = {
        sub: payload.sub as string,
        email: payload.email as string | undefined,
        name: (payload.name || payload.nickname) as string | undefined,
        nickname: payload.nickname as string | undefined,
        ...payload,
      };
    }
    next();
  } catch (error) {
    next(error);
  }
};

// For public routes: attaches req.user when a valid Bearer token is present, otherwise continues anonymously
export const optionalAuth = (req: Request, res: Response, next: NextFunction) => {
  if (!req.headers.authorization?.startsWith("Bearer ")) {
    return next();
  }
  checkJwt(req, res, (err?: any) => {
    if (err) return next(); // Invalid/expired token still allowed for public browsing
    extractUser(req, res, () => next());
  });
};

// Error handling middleware
export const handleAuthError = (err: any, req: any, res: any, next: any) => {
  if (
    err?.status === 401 ||
    err?.status === 403 ||
    err?.name === "UnauthorizedError" ||
    err?.name === "InvalidTokenError" ||
    err?.name === "InvalidRequestError" ||
    err?.name === "InsufficientScopeError"
  ) {
    return res.status(err.status || 401).json({
      success: false,
      message: err.message || "Invalid or missing authentication token",
    });
  }
  next(err);
};
