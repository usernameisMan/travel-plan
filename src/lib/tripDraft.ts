import type { DayTrack } from "@/components/traveTracks/Track";

const PREFIX = "planpingo:trip-draft:";

export interface TripDraft {
  savedAt: number;
  /** `updatedAt` of the saved plan these edits started from */
  baseUpdatedAt?: string | null;
  name: string;
  description: string;
  days: DayTrack[];
}

/** Drafts belong to one account, so people sharing a phone never see each other's edits. */
const draftKey = (owner: string, packetId?: string | number | null) => `${PREFIX}${owner}:${packetId || "new"}`;

export function readTripDraft(owner: string, packetId?: string | number | null): TripDraft | null {
  try {
    const draft = JSON.parse(window.localStorage.getItem(draftKey(owner, packetId)) || "null");
    return draft && Array.isArray(draft.days) && draft.days.length > 0 ? draft : null;
  } catch {
    return null;
  }
}

export function writeTripDraft(owner: string, packetId: string | number | null | undefined, draft: TripDraft) {
  try {
    window.localStorage.setItem(draftKey(owner, packetId), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: editing still works, there is just no local copy
  }
}

export function clearTripDraft(owner: string, packetId?: string | number | null) {
  try {
    window.localStorage.removeItem(draftKey(owner, packetId));
  } catch {
    // ignore
  }
}
