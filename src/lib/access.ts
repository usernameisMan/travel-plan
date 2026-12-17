export type AccessMode = "private" | "free" | "code_gated";
/** Everything the share dialog offers: "link" is an unlisted plan that anyone with its link can open */
export type ShareMode = AccessMode | "link";
/** "creator_month" opens all public routes of one creator for 30 days; the others open a single route */
export type PassType = "1day" | "permanent" | "creator_month";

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

/** A share code alone is not enough: making a plan private keeps the code but turns its link off */
export function getShareMode(packet?: ShareFields | null): ShareMode {
  const mode = getAccessMode(packet);
  return mode === "private" && packet?.shareCode && packet.shareType === "free" ? "link" : mode;
}

/** Where to send people so they can open the plan; null while only its owner can */
export function getSharePath(packet?: ShareFields | null): string | null {
  const mode = getShareMode(packet);
  if (!packet || mode === "private") return null;
  return mode === "link" ? `/shared/${packet.shareCode}` : `/travelPlans/${packet.id}`;
}

export function getAccessLabel(mode: ShareMode, isZh: boolean): string {
  if (mode === "link") return isZh ? "链接分享" : "Link only";
  if (mode === "code_gated") return isZh ? "凭码解锁" : "Code-Gated";
  if (mode === "free") return isZh ? "免费公开" : "Public";
  return isZh ? "私密" : "Private";
}

/** Short name of the access a pass gives, e.g. for a badge ("阅读订阅" access, not the code itself) */
export function getPassLabel(passType: PassType, isZh: boolean): string {
  if (passType === "1day") return isZh ? "1 日码" : "1-Day";
  if (passType === "creator_month") return isZh ? "阅读订阅" : "Subscription";
  return isZh ? "永久卡" : "Permanent";
}

/** The code as a thing you make, sell or redeem, in the words GLOSSARY.md uses */
export function getCodeTypeName(passType: PassType, isZh: boolean): string {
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
      ? "读者一直可看，并在「我的旅行计划」里保存一份副本；你之后的修改不会同步给他"
      : "Readers keep access and get a copy in My plans; your later edits do not reach it";
  }
  return isZh
    ? "在「我的旅行计划」里永久保存一份路线副本，作者之后的修改不影响它"
    : "Keeps a copy of the route in My plans for good, even if the creator edits it later";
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
