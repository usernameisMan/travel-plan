import { Router, Request, Response } from "express";
import type { Router as ExpressRouter } from "express";
import { AppDataSource } from "../lib/data-source";
import { ensureCreatorTables } from "../lib/creator-tables";
import type { PassType } from "../lib/access";
import { WECHAT_PROVIDER, unbindWechat } from "../lib/account-binding";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, isAcceptablePassword, setPassword } from "../lib/passwords";
import { PHONE_PROVIDER } from "../lib/phone-limits";
import { readSessionSignIn } from "../lib/user-sessions";
import {
  ensureUserAccount,
  findUserByUsername,
  getMyAccount,
  normalizeUsername,
  renameUser,
  setDisplayName,
  UsernameError,
} from "../lib/user-accounts";
import { Packet } from "../lib/entities/Packet";
import { parseId, recordCloneLog, redeemCode, RedeemError } from "./creator";

const router: ExpressRouter = Router();

const MAX_FRIENDS = 500;
// A grant uses up a code the creator already has. Only "7day" codes can still be made, but unused
// codes of the retired types are kept rights and can still be handed out
const GRANT_PASS_TYPES: PassType[] = ["7day", "1day", "permanent", "creator_month"];

// What the creator sees when a grant is refused. Nothing is used up in any of these cases.
const GRANT_ERROR_MESSAGES: Record<string, string> = {
  OWN_ROUTE: "不能授权给自己",
  ALREADY_UNLOCKED: "对方已永久解锁这条路线，未消耗卡密",
  ALREADY_SUBSCRIBED: "对方的阅读订阅已覆盖这条路线，未消耗卡密",
  CREATOR_EMPTY: "你目前没有公开的凭码路线，阅读订阅授权不会生效，未消耗卡密",
  ROUTE_NOT_FOUND: "路线不存在",
  ROUTE_DISABLED: "该路线已被官方停用，未消耗卡密",
};

function sendError(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, code, message });
}

function handleUnexpected(res: Response, label: string, error: unknown) {
  if (error instanceof UsernameError) return sendError(res, error.status, error.code, error.message);
  console.error(`Error in ${label}:`, error);
  res.status(500).json({ success: false, message: "Internal server error" });
}

// ─── My account: username, editable name and our own user ID ─────────────────
router.get("/me/account", async (req: Request, res: Response) => {
  try {
    const account = await getMyAccount(req.user);
    if (!account) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    res.json({ success: true, data: account });
  } catch (error) {
    handleUnexpected(res, "GET /me/account", error);
  }
});

// Either field may be sent alone; older clients only send username
router.put("/me/account", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const body = req.body || {};
    const hasUsername = body.username !== undefined;
    const hasDisplayName = body.displayName !== undefined;
    if (!hasUsername && !hasDisplayName) {
      return sendError(res, 400, "NOTHING_TO_SAVE", "没有要保存的内容");
    }
    await ensureUserAccount(req.user);
    if (hasUsername) await renameUser(userId, body.username);
    if (hasDisplayName) await setDisplayName(userId, body.displayName);
    const account = await getMyAccount(req.user);
    const message = hasUsername && !hasDisplayName ? "用户名已保存" : "已保存";
    res.json({ success: true, data: account, message });
  } catch (error) {
    handleUnexpected(res, "PUT /me/account", error);
  }
});

// The password for signing in to the mini program with the username. Setting a new one does not ask for
// the old one: a forgotten password is replaced the same way. That is why only a website sign-in may do
// it, not a session that came from WeChat or from the password itself.
router.put("/me/password", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const signIn = await readSessionSignIn(req);
    if (!req.auth && signIn?.provider !== PHONE_PROVIDER) {
      return sendError(res, 403, "WEBSITE_ONLY", "请在网站上用手机号或邮箱登录后设置密码");
    }
    const password = req.body?.password;
    if (!isAcceptablePassword(password)) {
      return sendError(res, 400, "INVALID_PASSWORD", `密码需要 ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 个字符`);
    }
    await ensureUserAccount(req.user);
    await setPassword(userId, password);
    res.json({ success: true, data: await getMyAccount(req.user), message: "密码已保存" });
  } catch (error) {
    handleUnexpected(res, "PUT /me/password", error);
  }
});

// From the mini program: this WeChat user only. From the website: every WeChat user on the account.
router.delete("/me/wechat", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) return sendError(res, 401, "UNAUTHENTICATED", "请先登录");
    const signIn = await readSessionSignIn(req);
    const own = signIn?.provider === WECHAT_PROVIDER ? signIn.identityId : null;
    if (!(await unbindWechat(userId, own))) {
      return sendError(res, 409, "NOT_BOUND", "这个账号还没有绑定手机号或网站账号");
    }
    res.json({ success: true, data: await getMyAccount(req.user), message: "已解除微信绑定" });
  } catch (error) {
    handleUnexpected(res, "DELETE /me/wechat", error);
  }
});

// Exact match only, so the endpoint cannot be used to list users
router.get("/users/lookup", async (req: Request, res: Response) => {
  try {
    const user = await findUserByUsername(req.query.username);
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "没有找到这个用户名");
    res.json({
      success: true,
      data: { username: user.username, displayName: user.displayName, isSelf: user.userId === req.user?.sub },
    });
  } catch (error) {
    handleUnexpected(res, "GET /users/lookup", error);
  }
});

// ─── Friends: a creator's own contact list ──────────────────────────────────
async function listFriends(userId: string) {
  return AppDataSource.query(
    `SELECT a.username,
            COALESCE(NULLIF(p.display_name, ''), a.display_name, '') AS "displayName",
            f.created_at AS "addedAt"
     FROM user_friends f
     JOIN user_accounts a ON a.user_id = f.friend_id
     LEFT JOIN creator_profiles p ON p.user_id = f.friend_id
     WHERE f.user_id = $1
     ORDER BY f.created_at DESC
     LIMIT ${MAX_FRIENDS}`,
    [userId]
  );
}

router.get("/friends", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    res.json({ success: true, data: await listFriends(req.user!.sub) });
  } catch (error) {
    handleUnexpected(res, "GET /friends", error);
  }
});

router.post("/friends", async (req: Request, res: Response) => {
  try {
    const userId = req.user!.sub;
    const friend = await findUserByUsername(req.body?.username);
    if (!friend) return sendError(res, 404, "USER_NOT_FOUND", "没有找到这个用户名");
    if (friend.userId === userId) return sendError(res, 400, "SELF", "不能添加自己为好友");

    const [{ count }] = await AppDataSource.query(
      `SELECT COUNT(*)::int AS count FROM user_friends WHERE user_id = $1`,
      [userId]
    );
    if (count >= MAX_FRIENDS) {
      return sendError(res, 409, "TOO_MANY_FRIENDS", `好友最多 ${MAX_FRIENDS} 位，请先删除一些`);
    }
    const inserted = await AppDataSource.query(
      `INSERT INTO user_friends (user_id, friend_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING friend_id`,
      [userId, friend.userId]
    );
    res.status(inserted.length ? 201 : 200).json({
      success: true,
      data: await listFriends(userId),
      message: inserted.length ? `已添加 ${friend.username} 为好友` : `${friend.username} 已经是你的好友`,
    });
  } catch (error) {
    handleUnexpected(res, "POST /friends", error);
  }
});

router.delete("/friends/:username", async (req: Request, res: Response) => {
  try {
    const userId = req.user!.sub;
    const friend = await findUserByUsername(req.params.username);
    if (friend) {
      await AppDataSource.query(`DELETE FROM user_friends WHERE user_id = $1 AND friend_id = $2`, [
        userId,
        friend.userId,
      ]);
    }
    res.json({ success: true, data: await listFriends(userId) });
  } catch (error) {
    handleUnexpected(res, "DELETE /friends", error);
  }
});

// ─── Grants: give a user access directly, using up one unused code ──────────
interface RemainingCodes {
  /** Unused reading-subscription codes */
  subscription: number;
  /** Route id → unused codes of each type */
  routes: Record<string, { "7day": number; "1day": number; permanent: number }>;
}

async function loadRemainingCodes(creatorId: string): Promise<RemainingCodes> {
  const rows: Array<{ packetId: number | null; passType: string; count: number }> = await AppDataSource.query(
    `SELECT packet_id AS "packetId", pass_type AS "passType", COUNT(*)::int AS count
     FROM guide_redeem_codes
     WHERE creator_id = $1 AND used_by IS NULL
     GROUP BY packet_id, pass_type`,
    [creatorId]
  );
  const remaining: RemainingCodes = { subscription: 0, routes: {} };
  for (const row of rows) {
    if (row.passType === "creator_month") {
      remaining.subscription += row.count;
    } else if (row.packetId !== null) {
      const key = String(row.packetId);
      remaining.routes[key] ||= { "7day": 0, "1day": 0, permanent: 0 };
      const type: "7day" | "1day" | "permanent" =
        row.passType === "7day" || row.passType === "1day" ? row.passType : "permanent";
      remaining.routes[key][type] += row.count;
    }
  }
  return remaining;
}

function listGrants(creatorId: string) {
  return AppDataSource.query(
    `SELECT g.id, g.pass_type AS "passType", g.packet_id AS "packetId", p.name AS "routeName",
            a.username, g.expires_at AS "expiresAt", g.created_at AS "createdAt"
     FROM creator_grants g
     LEFT JOIN user_accounts a ON a.user_id = g.target_user_id
     LEFT JOIN packet p ON p.id = g.packet_id
     WHERE g.creator_id = $1
     ORDER BY g.created_at DESC, g.id DESC
     LIMIT 50`,
    [creatorId]
  );
}

router.get("/creator/grants", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const creatorId = req.user!.sub;
    const [grants, remaining] = await Promise.all([listGrants(creatorId), loadRemainingCodes(creatorId)]);
    res.json({ success: true, data: { grants, remaining } });
  } catch (error) {
    handleUnexpected(res, "GET /creator/grants", error);
  }
});

// Takes the newest unused code: older ones are more likely to have been handed out already
async function findUnusedCode(creatorId: string, passType: PassType, packetId: number | null) {
  const [row] = await AppDataSource.query(
    packetId === null
      ? `SELECT id, code FROM guide_redeem_codes
         WHERE creator_id = $1 AND pass_type = $2 AND packet_id IS NULL AND used_by IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 1`
      : `SELECT id, code FROM guide_redeem_codes
         WHERE creator_id = $1 AND pass_type = $2 AND packet_id = $3 AND used_by IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 1`,
    packetId === null ? [creatorId, passType] : [creatorId, passType, packetId]
  );
  return (row as { id: number; code: string } | undefined) ?? null;
}

router.post("/creator/grants", async (req: Request, res: Response) => {
  try {
    await ensureCreatorTables();
    const creatorId = req.user!.sub;
    const passType = req.body?.passType as PassType;
    if (!GRANT_PASS_TYPES.includes(passType)) {
      return sendError(res, 400, "INVALID_PASS_TYPE", "请选择授权类型");
    }

    const username = normalizeUsername(req.body?.username);
    if (!username) return sendError(res, 400, "USERNAME_REQUIRED", "请输入对方的用户名");
    const target = await findUserByUsername(username);
    if (!target) return sendError(res, 404, "USER_NOT_FOUND", "没有找到这个用户名");
    if (target.userId === creatorId) return sendError(res, 400, "SELF", GRANT_ERROR_MESSAGES.OWN_ROUTE);

    let packetId: number | null = null;
    if (passType !== "creator_month") {
      packetId = parseId(String(req.body?.packetId ?? ""));
      if (packetId === null) return sendError(res, 400, "ROUTE_REQUIRED", "请选择要授权的路线");
      const owned = await AppDataSource.getRepository(Packet).findOne({ where: { id: packetId, userId: creatorId } });
      if (!owned) return sendError(res, 404, "ROUTE_NOT_FOUND", GRANT_ERROR_MESSAGES.ROUTE_NOT_FOUND);
    }

    // Another grant can take the same code at the same moment; then try the next one
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = await findUnusedCode(creatorId, passType, packetId);
      if (!code) {
        return sendError(res, 409, "NO_CODES_LEFT", "这种卡密已经用完，请先生成后再授权");
      }
      try {
        // The grant is recorded in the redemption's transaction: no code is used up without a record
        const outcome = await redeemCode(target.userId, code.code, packetId, (manager, redeemed) =>
          manager.query(
            `INSERT INTO creator_grants (creator_id, target_user_id, packet_id, pass_type, code_id, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [creatorId, target.userId, packetId, passType, code.id, redeemed.accessExpiresAt]
          )
        );
        if (outcome.packet && outcome.boundPacket) {
          await recordCloneLog({
            userId: target.userId,
            sourcePacketId: outcome.packet.id,
            sourcePacketName: outcome.packet.name || "",
            clonedPacketId: outcome.boundPacket.id,
            clonedPacketName: outcome.boundPacket.name || "",
            sourceType: "redeem",
          });
        }
        const [grants, remaining] = await Promise.all([listGrants(creatorId), loadRemainingCodes(creatorId)]);
        return res.status(201).json({
          success: true,
          data: { grants, remaining, expiresAt: outcome.accessExpiresAt },
          message: `已授权给 ${target.username}`,
        });
      } catch (error) {
        if (!(error instanceof RedeemError)) throw error;
        if (error.code === "INVALID_CODE") continue;
        return sendError(res, error.status, error.code, GRANT_ERROR_MESSAGES[error.code] || error.message);
      }
    }
    sendError(res, 409, "BUSY", "授权的人太多，请稍后重试");
  } catch (error) {
    handleUnexpected(res, "POST /creator/grants", error);
  }
});

export default router;
