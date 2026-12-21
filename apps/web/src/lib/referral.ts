import { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";

/** GET /api/referrals/me; keep in step with MyReferrals in apps/api/lib/referrals.ts */
export interface MyReferrals {
  uid: number | null;
  invitedCount: number;
  rewardedCount: number;
  earnedCredits: number;
  rewardCredits: number;
  monthlyCap: number;
  minStopsPerDay: number;
  /** The account is less than a day old: show the one-time invite card */
  newAccount: boolean;
  invited: boolean;
}

/** The query parameter an invite link carries: the inviter's numeric user ID */
export const INVITE_PARAM = "invite";
const PENDING_INVITE_KEY = "ppg-pending-invite";
// An invite link seen more than this long ago is no longer bound (the backend also limits it to new accounts)
const PENDING_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const INTRO_SEEN_KEY = "ppg-invite-intro-seen";

/** Opens the one invite dialog mounted in the root layout */
export const OPEN_INVITE_EVENT = "open-invite";

export function openInvite() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_INVITE_EVENT));
}

export function inviteLink(uid: number): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://www.planpingo.site";
  return `${origin}/?${INVITE_PARAM}=${uid}`;
}

/** Remembers the inviter from the current URL, so it survives the round trip through Auth0 */
export function rememberInviteFromUrl() {
  if (typeof window === "undefined") return;
  const raw = new URLSearchParams(window.location.search).get(INVITE_PARAM);
  if (!raw || !/^\d{1,15}$/.test(raw)) return;
  try {
    localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify({ uid: Number(raw), at: Date.now() }));
  } catch {
    // private mode: the invite is simply not bound
  }
}

function readPendingInvite(): number | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_INVITE_KEY) || "null");
    if (!parsed || typeof parsed.uid !== "number" || Date.now() - Number(parsed.at) > PENDING_INVITE_TTL_MS) {
      localStorage.removeItem(PENDING_INVITE_KEY);
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function clearPendingInvite() {
  try {
    localStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // nothing to clear
  }
}

/**
 * Binds the signed-in account to the remembered inviter. The backend decides whether the account is
 * new enough; any answer from it ends the attempt, only a network failure keeps it for next time.
 */
export async function claimPendingInvite(): Promise<void> {
  const inviterUid = readPendingInvite();
  if (inviterUid === null) return;
  try {
    await http.post("/api/referrals/claim", { inviterUid });
    clearPendingInvite();
  } catch (error) {
    if (error instanceof HttpError && error.status >= 400 && error.status < 500 && error.status !== 401) {
      clearPendingInvite();
    }
  }
}

export function hasSeenInviteIntro(uid: number): boolean {
  try {
    return localStorage.getItem(`${INTRO_SEEN_KEY}-${uid}`) === "1";
  } catch {
    return true;
  }
}

export function markInviteIntroSeen(uid: number) {
  try {
    localStorage.setItem(`${INTRO_SEEN_KEY}-${uid}`, "1");
  } catch {
    // shows again next time; harmless
  }
}

/**
 * The signed-in user's invite numbers. `unavailable` is true while the backend does not have the
 * referral API yet (404), so callers hide the invite entry instead of showing an error.
 */
export function useMyReferrals(enabled = true) {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const [data, setData] = useState<MyReferrals | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const reload = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      const res = await http.get<{ data: MyReferrals }>("/api/referrals/me");
      setData(res?.data || null);
      setUnavailable(false);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) setUnavailable(true);
      else console.error("Failed to load invite info:", error);
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  return { data, unavailable, reload };
}
