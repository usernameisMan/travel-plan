import type { DayTrack } from "@/components/traveTracks/Track";

const PREFIX = "planpingo:trip-draft:";
const SESSION_KEY = "planpingo:editor-session";

export interface TripDraft {
  savedAt: number;
  /** `updatedAt` of the saved plan these edits started from */
  baseUpdatedAt?: string | null;
  name: string;
  description: string;
  days: DayTrack[];
}

/** A draft and the storage key it was found under, so restoring or discarding touches only that copy */
export interface FoundTripDraft {
  key: string;
  draft: TripDraft;
}

/**
 * Each browser tab gets its own slot for a new, never-saved route, so two tabs drafting new routes
 * do not overwrite each other. sessionStorage survives a reload of the same tab.
 */
function editorSessionId(): string {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "tab";
  }
}

/**
 * Drafts belong to one account, so people sharing a phone never see each other's edits.
 * Saved routes keep one slot per route (`<owner>:<packetId>`); new routes use `<owner>:new:<tab>`.
 * The older shared slot `<owner>:new` is still read, so drafts written before this change are offered too.
 */
const ownDraftKey = (owner: string, packetId?: string | number | null) =>
  packetId ? `${PREFIX}${owner}:${packetId}` : `${PREFIX}${owner}:new:${editorSessionId()}`;

function parseDraft(raw: string | null): TripDraft | null {
  try {
    const draft = JSON.parse(raw || "null");
    return draft && Array.isArray(draft.days) && draft.days.length > 0 ? draft : null;
  } catch {
    return null;
  }
}

/**
 * The unsaved draft to offer when the editor opens. For a new route this is the tab's own draft, or
 * else the newest new-route draft left by another tab or by the older shared slot.
 */
export function findTripDraft(owner: string, packetId?: string | number | null): FoundTripDraft | null {
  try {
    const own = ownDraftKey(owner, packetId);
    const ownDraft = parseDraft(window.localStorage.getItem(own));
    if (ownDraft || packetId) return ownDraft ? { key: own, draft: ownDraft } : null;

    const newPrefix = `${PREFIX}${owner}:new`;
    let best: FoundTripDraft | null = null;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || (key !== newPrefix && !key.startsWith(`${newPrefix}:`))) continue;
      const draft = parseDraft(window.localStorage.getItem(key));
      if (draft && (!best || (draft.savedAt || 0) > (best.draft.savedAt || 0))) best = { key, draft };
    }
    return best;
  } catch {
    return null;
  }
}

export function writeTripDraft(owner: string, packetId: string | number | null | undefined, draft: TripDraft) {
  try {
    window.localStorage.setItem(ownDraftKey(owner, packetId), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: editing still works, there is just no local copy
  }
}

/** Removes this tab's own draft (after saving, or leaving without saving) */
export function clearTripDraft(owner: string, packetId?: string | number | null) {
  clearTripDraftKey(ownDraftKey(owner, packetId));
}

/** Removes the draft found under a given key, e.g. one another tab left behind */
export function clearTripDraftKey(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Moves a found draft into this tab's own slot, so later edits keep it up to date */
export function adoptTripDraft(found: FoundTripDraft, owner: string, packetId?: string | number | null) {
  const own = ownDraftKey(owner, packetId);
  if (found.key === own) return;
  try {
    // Written before the old copy is removed, so a failure never leaves no copy at all
    window.localStorage.setItem(own, JSON.stringify(found.draft));
    window.localStorage.removeItem(found.key);
  } catch {
    // Keep the old copy; the next edit writes the own slot anyway
  }
}
