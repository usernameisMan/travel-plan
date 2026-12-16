export type AccessMode = "private" | "free" | "code_gated";
export type PassType = "1day" | "permanent";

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

export function getAccessLabel(mode: AccessMode, isZh: boolean): string {
  if (mode === "code_gated") return isZh ? "凭码解锁" : "Code-Gated";
  if (mode === "free") return isZh ? "免费公开" : "Public";
  return isZh ? "私密" : "Private";
}

export function getPassLabel(passType: PassType, isZh: boolean): string {
  if (passType === "1day") return isZh ? "1 日码" : "1-Day";
  return isZh ? "永久卡" : "Permanent";
}
