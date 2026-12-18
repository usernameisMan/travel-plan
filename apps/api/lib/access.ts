import type { Packet } from "./entities/Packet";
import type { PacketPurchase } from "./entities/PacketPurchase";

/** "creator_month" opens every public route of one creator; the others open a single route */
export type PassType = "1day" | "permanent" | "creator_month";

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

export interface RouteAccess {
  isOwner: boolean;
  unlocked: boolean;
  /** Time-limited passes are view-only: a copy would outlive the pass */
  canClone: boolean;
  /** The pass in use, null for the owner and for open routes */
  passType: PassType | null;
  /** When the pass in use runs out, null when access does not end */
  expiresAt: Date | null;
  /** Set while locked: the pass that ran out last */
  expiredPassType: PassType | null;
}

/** An admin took the route down: nobody but its creator may open it, whatever pass they hold */
export function isAdminDisabled(packet: { adminDisabledAt?: Date | string | null }): boolean {
  return Boolean(packet.adminDisabledAt);
}

/** The only place that decides who may see or copy a route's stops. */
export function resolveRouteAccess(
  packet: Pick<Packet, "shareType" | "isPublic" | "cost" | "userId"> & { adminDisabledAt?: Date | string | null },
  userId?: string | null,
  purchase?: PacketPurchase | null,
  /** End of the user's subscription to this route's creator, past or future */
  subscriptionEndsAt?: Date | null
): RouteAccess {
  const open = { unlocked: true, canClone: true, passType: null, expiresAt: null, expiredPassType: null };
  if (userId && packet.userId === userId) return { ...open, isOwner: true };
  if (isAdminDisabled(packet)) {
    return { isOwner: false, unlocked: false, canClone: false, passType: null, expiresAt: null, expiredPassType: null };
  }

  const codeActive = isPurchaseActive(purchase);
  if (codeActive && !purchase!.accessExpiresAt) return { ...open, isOwner: false, passType: "permanent" };
  if (packet.isPublic && !isCodeGatedPacket(packet)) return { ...open, isOwner: false };

  const passes: Array<{ passType: PassType; expiresAt: Date }> = [];
  if (purchase && !purchase.revoked && purchase.accessExpiresAt) {
    passes.push({ passType: "1day", expiresAt: new Date(purchase.accessExpiresAt) });
  }
  // A route the creator took down is no longer part of the subscription
  if (packet.isPublic && subscriptionEndsAt) {
    passes.push({ passType: "creator_month", expiresAt: new Date(subscriptionEndsAt) });
  }
  passes.sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());

  const latest = passes[0];
  const unlocked = Boolean(latest && latest.expiresAt.getTime() > Date.now());
  return {
    isOwner: false,
    unlocked,
    canClone: false,
    passType: unlocked ? latest.passType : null,
    expiresAt: unlocked ? latest.expiresAt : null,
    expiredPassType: !unlocked && latest ? latest.passType : null,
  };
}
