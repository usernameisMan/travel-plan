import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { ensureCreatorTables } from "../lib/creator-tables";
import { signInIdentity } from "../lib/user-accounts";
import { getSessionSecret, signSessionToken } from "../lib/user-sessions";

// Sign-in for the WeChat mini program (/api/wechat): a wx.login code is exchanged for our own session.

const router: ExpressRouter = Router();

const WECHAT_PROVIDER = "wechat_mp";
/** Prefix of the user_id given to accounts first made in the mini program; never contains the openid */
const WECHAT_USER_PREFIX = "wxmp";

function getWechatConfig(): { appId: string; secret: string } | null {
  const appId = process.env.WECHAT_MP_APPID?.trim();
  const secret = process.env.WECHAT_MP_SECRET?.trim();
  return appId && secret && getSessionSecret() ? { appId, secret } : null;
}

type CodeExchange = { openid: string; unionid: string | null } | { error: "INVALID_CODE" | "UNAVAILABLE" };

// 40029 wrong code, 40163 code already used, 41008 code missing: the client can ask wx.login for a new one
const RETRYABLE_CODE_ERRORS = [40029, 40163, 41008];

/** Asks WeChat who the code belongs to. The session_key it also returns is not needed and not kept. */
async function exchangeCode(config: { appId: string; secret: string }, code: string): Promise<CodeExchange> {
  const params = new URLSearchParams({
    appid: config.appId,
    secret: config.secret,
    js_code: code,
    grant_type: "authorization_code",
  });
  try {
    const resp = await fetch(`https://api.weixin.qq.com/sns/jscode2session?${params}`, {
      signal: AbortSignal.timeout(8000),
    });
    const body = (await resp.json()) as { openid?: string; unionid?: string; errcode?: number };
    if (typeof body.openid === "string" && body.openid) {
      return { openid: body.openid, unionid: typeof body.unionid === "string" ? body.unionid : null };
    }
    console.warn("[wechat] code exchange refused:", body.errcode);
    return { error: RETRYABLE_CODE_ERRORS.includes(Number(body.errcode)) ? "INVALID_CODE" : "UNAVAILABLE" };
  } catch (error) {
    // Only the error's name: the request URL holds the app secret
    console.warn("[wechat] code exchange failed:", (error as Error)?.name);
    return { error: "UNAVAILABLE" };
  }
}

// POST /api/wechat/session — { code } from wx.login → { token, expiresAt }
router.post("/session", async (req: Request, res: Response) => {
  const config = getWechatConfig();
  if (!config) {
    // Only in the server log: which variable to check in the backend's Vercel project (names, never values)
    const missing = ["WECHAT_MP_APPID", "WECHAT_MP_SECRET"].filter((name) => !process.env[name]?.trim());
    if (!getSessionSecret()) missing.push("SESSION_TOKEN_SECRET (at least 32 characters)");
    console.warn("[wechat] sign-in is not configured, missing:", missing.join(", "));
    return res.status(503).json({ success: false, code: "WECHAT_NOT_CONFIGURED", message: "微信登录还没有开通" });
  }
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!code || code.length > 200) {
    return res.status(400).json({ success: false, code: "INVALID_CODE", message: "微信登录失败，请重试" });
  }
  try {
    const exchange = await exchangeCode(config, code);
    if ("error" in exchange) {
      const status = exchange.error === "INVALID_CODE" ? 400 : 502;
      return res.status(status).json({ success: false, code: exchange.error, message: "微信登录失败，请重试" });
    }
    await ensureCreatorTables();
    const identityId = await signInIdentity({
      provider: WECHAT_PROVIDER,
      providerUserId: exchange.openid,
      userIdPrefix: WECHAT_USER_PREFIX,
      profile: exchange.unionid ? { unionid: exchange.unionid } : null,
    });
    const session = signSessionToken(identityId);
    res.json({ success: true, data: session });
  } catch (error) {
    console.error("Error in POST /wechat/session:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
