import { create } from "zustand";
import { http } from "@/lib/http";

/** GET /api/announcements/current; keep in step with apps/api/api/announcements.ts */
export interface Announcement {
  /** Goes up with every publish; reading one version never hides a later one */
  version: number;
  titleZh: string;
  contentZh: string;
  /** Null when the admin wrote no English text; show the Chinese then */
  titleEn: string | null;
  contentEn: string | null;
  publishedAt: string;
  /** The signed-in user has read this version on some device; always false for visitors */
  read: boolean;
}

const READ_VERSION_KEY = "ppg-announcement-read";

/** Whether the announcement dialog is on screen, so other automatic dialogs can wait for it */
export const useAnnouncementOpen = create<{ open: boolean }>(() => ({ open: false }));

export async function fetchAnnouncement(): Promise<Announcement | null> {
  const res = await http.get<{ data: Announcement | null }>("/api/announcements/current", {
    requiresAuth: false,
    optionalAuth: true,
  });
  return res?.data ?? null;
}

/** The newest version marked as read in this browser */
export function readVersionInBrowser(): number {
  try {
    return Number(localStorage.getItem(READ_VERSION_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function markReadInBrowser(version: number) {
  try {
    localStorage.setItem(READ_VERSION_KEY, String(Math.max(version, readVersionInBrowser())));
  } catch {
    // private mode: a visitor sees it again next time
  }
}

export function markReadOnAccount(version: number) {
  return http.post("/api/announcements/read", { version });
}
