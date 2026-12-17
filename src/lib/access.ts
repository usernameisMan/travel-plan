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

export function getPassLabel(passType: PassType, isZh: boolean): string {
  if (passType === "1day") return isZh ? "1 日码" : "1-Day";
  if (passType === "creator_month") return isZh ? "阅读订阅" : "Subscription";
  return isZh ? "永久卡" : "Permanent";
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
