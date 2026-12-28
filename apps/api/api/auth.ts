import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { checkPassword } from "../lib/passwords";
import { CODE_LENGTH, checkSmsCode, getMissingSmsConfig, getSmsSignName, sendSmsCode } from "../lib/aliyun-sms";
import {
  PHONE_PROVIDER,
  clearChecks,
  hashClientIp,
  hashLoginName,
  hashPhone,
  releaseSend,
  reserveCheck,
  reserveSend,
} from "../lib/phone-limits";
import { normalizeUsername, signInIdentity } from "../lib/user-accounts";
import {
  SessionInvalidError,
  WEB_SESSION_TTL_SECONDS,
  createSession,
  readSessionIdentity,
} from "../lib/user-sessions";

// Our own sign-in (/api/auth): a mainland China phone number and a texted code, on the website and in the
// mini program. The first sign-in of a number makes its account. The mini program also takes a username
// with the password set on the website (lib/passwords.ts).

const router: ExpressRouter = Router();

/** Prefix of the user_id given to accounts first made by phone; never contains the number */
const PHONE_USER_PREFIX = "phone";

const fail = (res: Response, status: number, code: string, message: string, extra: object = {}) =>
  res.status(status).json({ success: false, code, message, ...extra });

/** The 11-digit number, or null. Accepts spaces, dashes and a leading +86. */
function readPhone(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 30) return null;
  const phone = raw.replace(/[\s-]/g, "").replace(/^(\+?86)(?=1\d{10}$)/, "");
  return /^1[3-9]\d{9}$/.test(phone) ? phone : null;
}

/** Answers 503 and returns true when a variable is missing. The reply names the variables, never their values. */
function replyIfNotConfigured(res: Response): boolean {
  const missing = getMissingSmsConfig();
  if (missing.length === 0) return false;
  console.warn("[phone] sign-in is not configured, missing:", missing.join(", "));
  fail(res, 503, "SMS_NOT_CONFIGURED", "短信登录还没有开通", { missingConfig: missing });
  return true;
}

/** What the website keeps after signing in: the token, and who it belongs to */
async function sessionResponse(identityId: number) {
  const [account] = await AppDataSource.query(
    `SELECT a.user_id AS "userId", COALESCE(NULLIF(p.display_name, ''), a.username) AS "name"
     FROM user_identities i
     JOIN user_accounts a ON a.uid = i.uid
     LEFT JOIN creator_profiles p ON p.user_id = a.user_id
     WHERE i.id = $1`,
    [identityId]
  );
  if (!account) throw new SessionInvalidError();
  return {
    success: true,
    data: { ...(await createSession(identityId, WEB_SESSION_TTL_SECONDS)), user: { sub: account.userId, name: account.name } },
  };
}

// POST /api/auth/phone/code — { phone } → texts a code
router.post("/phone/code", async (req: Request, res: Response) => {
  if (replyIfNotConfigured(res)) return;
  const phone = readPhone(req.body?.phone);
  if (!phone) return fail(res, 400, "INVALID_PHONE", "手机号格式不对");
  try {
    const slot = await reserveSend(await hashPhone(phone), await hashClientIp(req));
    if (!slot.ok) {
      if (slot.reason === "too_soon") {
        return fail(res, 429, "CODE_TOO_SOON", "验证码刚发过，请稍后再试", { retryAfter: slot.retryAfter });
      }
      if (slot.reason === "burst_limit") {
        return fail(res, 429, "BURST_LIMIT", "获取验证码的次数太多，请 10 分钟后再试");
      }
      return slot.reason === "phone_limit"
        ? fail(res, 429, "PHONE_LIMIT", "这个号码获取验证码太频繁，请稍后再试")
        : fail(res, 429, "SITE_LIMIT", "短信发送已达上限，请明天再试");
    }
    const result = await sendSmsCode(phone);
    if (result === "sent") {
      return res.json({ success: true, data: { retryAfter: slot.retryAfter, signName: getSmsSignName() } });
    }
    // After a timeout the message may still arrive, so that slot stays used
    if (result !== "unreachable") await releaseSend(slot.id);
    if (result === "invalid_phone") return fail(res, 400, "INVALID_PHONE", "手机号格式不对");
    if (result === "limited") return fail(res, 429, "PHONE_LIMIT", "这个号码获取验证码太频繁，请稍后再试");
    return fail(res, 502, "SMS_UNAVAILABLE", "短信发送失败，请稍后再试");
  } catch (error) {
    console.error("Error in POST /auth/phone/code:", error);
    return fail(res, 500, "INTERNAL", "Internal server error");
  }
});

// POST /api/auth/phone/session — { phone, code } → { token, expiresAt, user }
router.post("/phone/session", async (req: Request, res: Response) => {
  if (replyIfNotConfigured(res)) return;
  const phone = readPhone(req.body?.phone);
  if (!phone) return fail(res, 400, "INVALID_PHONE", "手机号格式不对");
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) return fail(res, 400, "INVALID_CODE", "验证码不对或已过期");
  try {
    const phoneHash = await hashPhone(phone);
    if (!(await reserveCheck(phoneHash, await hashClientIp(req)))) {
      return fail(res, 429, "TOO_MANY_CHECKS", "输错次数太多，请 10 分钟后再试");
    }
    const result = await checkSmsCode(phone, code);
    if (result === "wrong") return fail(res, 400, "INVALID_CODE", "验证码不对或已过期");
    if (result === "unavailable") return fail(res, 502, "SMS_UNAVAILABLE", "暂时无法核对验证码，请稍后再试");
    await clearChecks(phoneHash);
    const identityId = await signInIdentity({
      provider: PHONE_PROVIDER,
      providerUserId: phoneHash,
      userIdPrefix: PHONE_USER_PREFIX,
    });
    return res.json(await sessionResponse(identityId));
  } catch (error) {
    console.error("Error in POST /auth/phone/session:", error);
    return fail(res, 500, "INTERNAL", "Internal server error");
  }
});

// POST /api/auth/password/session — { username, password } → { token, expiresAt, user }
router.post("/password/session", async (req: Request, res: Response) => {
  // One answer for an unknown name, no password and a wrong one, so it does not tell which accounts have one
  const refuse = () => fail(res, 400, "WRONG_PASSWORD", "用户名或密码不对");
  const username = normalizeUsername(req.body?.username).slice(0, 100);
  if (!username) return refuse();
  try {
    const nameHash = await hashLoginName(username);
    if (!(await reserveCheck(nameHash, await hashClientIp(req), true))) {
      return fail(res, 429, "TOO_MANY_CHECKS", "输错次数太多，请 10 分钟后再试");
    }
    const identityId = await checkPassword(username, req.body?.password);
    if (identityId === null) return refuse();
    await clearChecks(nameHash);
    return res.json(await sessionResponse(identityId));
  } catch (error) {
    console.error("Error in POST /auth/password/session:", error);
    return fail(res, 500, "INTERNAL", "Internal server error");
  }
});

// POST /api/auth/session/renew — a session that is still valid → a new one with the full lifetime
router.post("/session/renew", async (req: Request, res: Response) => {
  try {
    const identityId = await readSessionIdentity(req);
    if (identityId === null) throw new SessionInvalidError();
    return res.json(await sessionResponse(identityId));
  } catch (error) {
    if (error instanceof SessionInvalidError) return fail(res, 401, "SESSION_INVALID", error.message);
    console.error("Error in POST /auth/session/renew:", error);
    return fail(res, 500, "INTERNAL", "Internal server error");
  }
});

export default router;
