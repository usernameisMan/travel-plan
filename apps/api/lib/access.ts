import type { Packet } from "./entities/Packet";
import type { PacketPurchase } from "./entities/PacketPurchase";

/**
 * "7day" is the only pass that can still be created. "1day", "permanent" and "creator_month" are retired:
 * codes and access made before stay valid, but no new ones are made.
 * "creator_month" opens every public route of one creator; the others open a single route.
 */
export type PassType = "7day" | "1day" | "permanent" | "creator_month";

/** The pass types a creator can still create codes of */
export const MINTABLE_PASS_TYPES: PassType[] = ["7day"];

/** How long a time-limited route pass lasts, counted from when the reader redeems it */
export const ROUTE_PASS_DURATION_MS: Partial<Record<PassType, number>> = {
  "7day": 7 * 24 * 60 * 60 * 1000,
  "1day": 24 * 60 * 60 * 1000,
};

// A route is Code-Gated when explicitly marked, or when it is a legacy listing that still carries a price
export function isCodeGatedPacket(packet: Pick<Packet, "shareType" | "isPublic" | "cost">): boolean {
  return (
    packet.shareType === "code_gated" ||
    (Boolean(packet.isPublic) && (parseFloat(packet.cost || "0") || 0) > 0)
  );
}

export type AccessMode = "private" | "free" | "code_gated";

/** Mirrors getAccessMode on the client */
export function getAccessMode(packet: Pick<Packet, "shareType" | "isPublic" | "cost">): AccessMode {
  if (isCodeGatedPacket(packet)) return "code_gated";
  return packet.isPublic ? "free" : "private";
}

/** A share link opens only a route that is listed and free for everyone */
export function isFreeSharePacket(packet: Pick<Packet, "shareType" | "isPublic" | "cost" | "shareCode">): boolean {
  return Boolean(packet.shareCode) && getAccessMode(packet) === "free";
}

/** After a route goes out as free or code-gated, its access cannot change again for this long (back to private is always allowed) */
export const SHARE_MODE_COOLDOWN_MS = 2 * 60 * 60 * 1000;

/** When the route's access may next change to free or code-gated; null when it may now */
export function shareModeCooldownEndsAt(packet: Pick<Packet, "shareModeChangedAt">, now = Date.now()): Date | null {
  if (!packet.shareModeChangedAt) return null;
  const ends = new Date(packet.shareModeChangedAt).getTime() + SHARE_MODE_COOLDOWN_MS;
  return ends > now ? new Date(ends) : null;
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
    // The purchase does not keep which timed pass made it; every pass created now is "7day"
    passes.push({ passType: "7day", expiresAt: new Date(purchase.accessExpiresAt) });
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
