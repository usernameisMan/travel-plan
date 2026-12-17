import { http, HttpError } from "@/lib/http";
import type { PassType } from "@/lib/access";

export interface RedeemResult {
  packetId: number;
  boundPacketId: number | null;
  guideName: string;
  passType: PassType;
  accessExpiresAt: string | null;
}

export async function redeemCode(code: string, guideId?: number): Promise<RedeemResult> {
  const endpoint = guideId ? `/api/marketplace/${guideId}/redeem` : "/api/redeem";
  const res = await http.post<{ data: RedeemResult }>(endpoint, { code: code.trim().toUpperCase() });
  return res.data;
}

/** Opens the redeem dialog on the Routes page, which also works signed out */
export function getRedeemEntryHref(code = ""): string {
  return `/travelPlans?redeem=1${code ? `&code=${encodeURIComponent(code)}` : ""}`;
}

// Permanent codes bind a private copy to the account; 1-day codes open the original route
export function getRedeemedHref(result: RedeemResult): string {
  return result.boundPacketId
    ? `/packets/${result.boundPacketId}/view`
    : `/travelPlans/${result.packetId}`;
}

export function getRedeemErrorMessage(error: unknown, isZh: boolean): string {
  const body = error instanceof HttpError ? error.body : undefined;
  switch (body?.code) {
    case "INVALID_CODE":
      return isZh ? "分享码无效或已被使用，请核对后重试" : "This code is invalid or already used";
    case "OWN_ROUTE":
      return isZh
        ? "这是你自己创作的路线，无需兑换，分享码未被消耗"
        : "This is your own route. The code was not used";
    case "ALREADY_UNLOCKED":
      return isZh
        ? "你已永久解锁该路线，分享码未被消耗"
        : "You already own this route. The code was not used";
    case "ROUTE_NOT_FOUND":
      return isZh ? "该分享码对应的路线已被删除" : "The route for this code no longer exists";
    default:
      return isZh ? "兑换失败，请稍后重试" : "Redemption failed, please try again";
  }
}
