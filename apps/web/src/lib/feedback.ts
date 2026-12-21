import { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";

/** open = waiting, accepted = an admin picked it up, resolved = done (the user may send another) */
export type FeedbackStatus = "open" | "accepted" | "resolved";

export interface FeedbackItem {
  id: number;
  content: string;
  pagePath: string | null;
  status: FeedbackStatus;
  createdAt: string;
  acceptedAt: string | null;
  resolvedAt: string | null;
}

// Same limits as apps/api/api/feedback.ts
export const FEEDBACK_MIN_LENGTH = 5;
export const FEEDBACK_MAX_LENGTH = 1000;

/** Where the profile page lists the user's feedback */
export const MY_FEEDBACK_ANCHOR = "my-feedback";
export const MY_FEEDBACK_HREF = `/profile#${MY_FEEDBACK_ANCHOR}`;

/** Any entry point opens the one feedback dialog mounted in the root layout */
export const OPEN_FEEDBACK_EVENT = "open-feedback";
/** Sent after a submit, so an open "My feedback" list loads again */
export const FEEDBACK_CHANGED_EVENT = "feedback-changed";

export function openFeedback() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));
}

export async function fetchMyFeedback(): Promise<{ items: FeedbackItem[]; hasPending: boolean }> {
  const res = await http.get<{ data?: FeedbackItem[]; hasPending?: boolean }>("/api/feedback/mine");
  const items = res?.data || [];
  return { items, hasPending: res?.hasPending ?? items.some((item) => item.status !== "resolved") };
}

export async function submitFeedback(content: string): Promise<FeedbackItem> {
  const pagePath = typeof window !== "undefined" ? window.location.pathname : undefined;
  const res = await http.post<{ data: FeedbackItem }>("/api/feedback", { content, pagePath });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FEEDBACK_CHANGED_EVENT));
  return res.data;
}

export type FeedbackSubmitError = "pending" | "tooShort" | "unavailable" | "failed";

export function getFeedbackSubmitError(error: unknown): FeedbackSubmitError {
  if (error instanceof HttpError) {
    if (error.status === 409 && error.body?.code === "FEEDBACK_PENDING") return "pending";
    if (error.status === 400) return "tooShort";
    // The backend has not been deployed with this feature yet
    if (error.status === 404) return "unavailable";
  }
  return "failed";
}

/**
 * The signed-in user's feedback. `unavailable` is true while the backend does not have the
 * feedback API yet (404), so callers can hide the list instead of showing an error.
 */
export function useMyFeedback(enabled = true) {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [hasPending, setHasPending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      const result = await fetchMyFeedback();
      setItems(result.items);
      setHasPending(result.hasPending);
      setUnavailable(false);
      setLoadFailed(false);
    } catch (error) {
      console.error("Failed to load feedback:", error);
      if (error instanceof HttpError && error.status === 404) setUnavailable(true);
      else setLoadFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    window.addEventListener(FEEDBACK_CHANGED_EVENT, reload);
    return () => window.removeEventListener(FEEDBACK_CHANGED_EVENT, reload);
  }, [enabled, reload]);

  return { items, hasPending, loaded, unavailable, loadFailed, reload };
}
