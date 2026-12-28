import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { WECHAT_PROVIDER, WECHAT_USER_PREFIX, bindWechat } from "../lib/account-binding";
import { ensureCreatorTables } from "../lib/creator-tables";
import { signInIdentity } from "../lib/user-accounts";
import { createSession, endSession } from "../lib/user-sessions";
import { checkSignedIn, extractUser } from "./middleware/auth";

// Sign-in for the WeChat mini program (/api/wechat): a wx.login code is exchanged for our own session,
// and a WeChat user can be bound to an account that is signed in another way.

const router: ExpressRouter = Router();

function getWechatConfig(): { appId: string; secret: string } | null {
  const appId = process.env.WECHAT_MP_APPID?.trim();
  const secret = process.env.WECHAT_MP_SECRET?.trim();
  return appId && secret ? { appId, secret } : null;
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

/** Who the request's wx.login code belongs to, or null after answering with what went wrong */
async function readWechatUser(req: Request, res: Response) {
  const config = getWechatConfig();
  if (!config) {
    // Only in the server log: which variable to check in the backend's Vercel project (names, never values)
    const missing = ["WECHAT_MP_APPID", "WECHAT_MP_SECRET"].filter((name) => !process.env[name]?.trim());
    console.warn("[wechat] sign-in is not configured, missing:", missing.join(", "));
    res.status(503).json({ success: false, code: "WECHAT_NOT_CONFIGURED", message: "微信登录还没有开通" });
    return null;
  }
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const exchange = !code || code.length > 200 ? { error: "INVALID_CODE" as const } : await exchangeCode(config, code);
  if ("error" in exchange) {
    const status = exchange.error === "INVALID_CODE" ? 400 : 502;
    res.status(status).json({ success: false, code: exchange.error, message: "微信登录失败，请重试" });
    return null;
  }
  return exchange;
}

// POST /api/wechat/session — { code } from wx.login → { token, expiresAt }
router.post("/session", async (req: Request, res: Response) => {
  try {
    const wechat = await readWechatUser(req, res);
    if (!wechat) return;
    await ensureCreatorTables();
    const identityId = await signInIdentity({
      provider: WECHAT_PROVIDER,
      providerUserId: wechat.openid,
      userIdPrefix: WECHAT_USER_PREFIX,
      profile: wechat.unionid ? { unionid: wechat.unionid } : null,
    });
    res.json({ success: true, data: await createSession(identityId) });
  } catch (error) {
    console.error("Error in POST /wechat/session:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// POST /api/wechat/bind — { code } from wx.login, with the token of the account to bind it to
// → { token, expiresAt, outcome }. The token in the answer replaces the one sent.
router.post("/bind", checkSignedIn, extractUser, async (req: Request, res: Response) => {
  try {
    const wechat = await readWechatUser(req, res);
    if (!wechat) return;
    const bound = await bindWechat(req.user!.sub, wechat);
    if (!bound) return res.status(401).json({ success: false, code: "SESSION_INVALID", message: "登录已失效，请重新登录" });
    const session = await createSession(bound.identityId);
    await endSession(req);
    res.json({ success: true, data: { ...session, outcome: bound.outcome } });
  } catch (error) {
    console.error("Error in POST /wechat/bind:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
