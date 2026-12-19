export type AccessMode = "private" | "free" | "code_gated";
/** Everything the share dialog offers. Link-only sharing was removed: only public free routes have a link */
export type ShareMode = AccessMode;
/**
 * Mirrors PassType on the server. "7day" is the only pass that can still be created; "1day", "permanent"
 * and "creator_month" are retired, but codes and access made before keep working.
 * "creator_month" opens all public routes of one creator for 30 days; the others open a single route.
 */
export type PassType = "7day" | "1day" | "permanent" | "creator_month";

/** Mirrors MINTABLE_PASS_TYPES on the server: the passes a creator can still create */
export const MINTABLE_PASS_TYPES: PassType[] = ["7day"];

interface AccessFields {
  isPublic?: boolean;
  shareType?: string;
  cost?: string | null;
}

// Mirrors isCodeGatedPacket on the server, including legacy listings that still carry a price
export function getAccessMode(packet?: AccessFields | null): AccessMode {
  if (!packet) return "private";
  if (packet.shareType === "code_gated") return "code_gated";
  if (!packet.isPublic) return "private";
  return (parseFloat(packet.cost || "0") || 0) > 0 ? "code_gated" : "free";
}

interface ShareFields extends AccessFields {
  id?: string | number;
  shareCode?: string | null;
}

/** A share code alone is not enough: an unlisted plan keeps its code but the link is off (old link-only plans too) */
export function getShareMode(packet?: ShareFields | null): ShareMode {
  return getAccessMode(packet);
}

/** Where to send people so they can open the plan; null while only its owner can */
export function getSharePath(packet?: ShareFields | null): string | null {
  const mode = getShareMode(packet);
  if (!packet || mode === "private") return null;
  return `/travelPlans/${packet.id}`;
}

/** Mirrors SHARE_MODE_COOLDOWN_MS on the server: after going out as free or code-gated, access stays put this long */
export const SHARE_MODE_COOLDOWN_MS = 2 * 60 * 60 * 1000;

/** When the plan's access may next change to free or code-gated; null when it may now (or the server sent no time) */
export function getShareModeCooldownEnd(changedAt?: string | null, now = Date.now()): Date | null {
  if (!changedAt) return null;
  const ends = new Date(changedAt).getTime() + SHARE_MODE_COOLDOWN_MS;
  return Number.isFinite(ends) && ends > now ? new Date(ends) : null;
}

export function getAccessLabel(mode: ShareMode, isZh: boolean): string {
  if (mode === "code_gated") return isZh ? "凭码解锁" : "Code-gated";
  if (mode === "free") return isZh ? "免费公开" : "Public";
  return isZh ? "私密" : "Private";
}

/** Short name of the access a pass gives, e.g. for a badge ("阅读订阅" access, not the code itself) */
export function getPassLabel(passType: PassType, isZh: boolean): string {
  if (passType === "7day") return isZh ? "7 天权限" : "7-Day";
  if (passType === "1day") return isZh ? "1 日码" : "1-Day";
  if (passType === "creator_month") return isZh ? "阅读订阅" : "Subscription";
  return isZh ? "永久卡" : "Permanent";
}

/** The code as a thing you make, sell or redeem, in the words GLOSSARY.md uses */
export function getCodeTypeName(passType: PassType, isZh: boolean): string {
  if (passType === "7day") return isZh ? "7 天私密访问权限" : "7-day private pass";
  if (passType === "1day") return isZh ? "1 日码" : "1-day code";
  if (passType === "creator_month") return isZh ? "阅读订阅码" : "Subscription code";
  return isZh ? "永久卡" : "Permanent code";
}

/**
 * What a code of each type opens, the one place this is worded. Mirrors resolveRouteAccess on the
 * server: a permanent code saves a private copy to the reader's plans (author edits do not reach it);
 * 1-day and subscription access is view only.
 * - "reader": said to the person holding the code; the route is the one the code belongs to
 * - "creator": said to the person making codes for their own route
 */
export function getPassDescription(
  passType: PassType,
  isZh: boolean,
  audience: "reader" | "creator" = "reader"
): string {
  const forCreator = audience === "creator";
  if (passType === "7day") {
    if (forCreator) {
      return isZh
        ? "读者激活后 7 天内可随时查看并导航这条路线，到期自动失效"
        : "Readers can view and navigate this route for 7 days from when they activate it; then it expires";
    }
    return isZh
      ? "激活后 7 天内可随时查看并导航码对应的路线，到期自动失效"
      : "Opens the code's route to view and navigate for 7 days from activation; then it expires";
  }
  if (passType === "1day") {
    if (forCreator) {
      return isZh ? "读者兑换后 24 小时内可查看这条路线，只能查看" : "Readers can view this route for 24 hours, view only";
    }
    return isZh ? "兑换后 24 小时内可查看码对应的路线，只能查看" : "Opens the code's route for 24 hours, view only";
  }
  if (passType === "creator_month") {
    if (forCreator) {
      return isZh
        ? "读者 30 天内可查看你的全部公开路线，包括期间新发布的，只能查看"
        : "Readers can view all your public routes for 30 days, including new ones, view only";
    }
    return isZh
      ? "30 天内可查看这位创作者的全部公开路线，只能查看"
      : "All of the creator's public routes for 30 days, view only";
  }
  if (forCreator) {
    return isZh
      ? "读者一直可看，并在「我的路线」里保存一份副本；你之后的修改不会同步给他"
      : "Readers keep access and get a copy in My routes; your later edits do not reach it";
  }
  return isZh
    ? "在「我的路线」里永久保存一份路线副本，作者之后的修改不影响它"
    : "Keeps a copy of the route in My routes for good, even if the creator edits it later";
}

export const isPassActive = (expiresAt?: string | null) =>
  Boolean(expiresAt) && new Date(expiresAt!).getTime() > Date.now();

export const formatPassEnd = (expiresAt: string, isZh: boolean) =>
  new Date(expiresAt).toLocaleString(isZh ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
