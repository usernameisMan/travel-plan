import type { Packet } from "./entities/Packet";
import type { PacketPurchase } from "./entities/PacketPurchase";

// A route is Code-Gated when explicitly marked, or when it is a legacy listing that still carries a price
export function isCodeGatedPacket(packet: Pick<Packet, "shareType" | "isPublic" | "cost">): boolean {
  return (
    packet.shareType === "code_gated" ||
    (Boolean(packet.isPublic) && (parseFloat(packet.cost || "0") || 0) > 0)
  );
}

export function isPurchaseActive(purchase?: PacketPurchase | null): boolean {
  if (!purchase || purchase.revoked) return false;
  if (!purchase.accessExpiresAt) return true;
  return new Date(purchase.accessExpiresAt).getTime() > Date.now();
}
