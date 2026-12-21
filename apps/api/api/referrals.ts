import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { claimReferral, getMyReferrals, ReferralError } from "../lib/referrals";

const router: ExpressRouter = Router();

function sendError(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, code, message });
}

function handleUnexpected(res: Response, label: string, error: unknown) {
  if (error instanceof ReferralError) return sendError(res, error.status, error.code, error.message);
  console.error(`Error in ${label}:`, error);
  res.status(500).json({ success: false, message: "Internal server error" });
}

// GET /api/referrals/me — my invite ID, how many I invited and what it earned
router.get("/me", async (req: Request, res: Response) => {
  try {
    const data = await getMyReferrals(req.user);
    if (!data) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    res.json({ success: true, data });
  } catch (error) {
    handleUnexpected(res, "GET /referrals/me", error);
  }
});

// POST /api/referrals/claim — { inviterUid }: bind a brand-new account to the inviter from the link
router.post("/claim", async (req: Request, res: Response) => {
  try {
    if (!req.user?.sub) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const data = await claimReferral(req, req.body?.inviterUid);
    res.json({ success: true, data });
  } catch (error) {
    handleUnexpected(res, "POST /referrals/claim", error);
  }
});

export default router;
