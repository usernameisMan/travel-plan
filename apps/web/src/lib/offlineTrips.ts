import { create } from "zustand";
import { HttpError, isNetworkError } from "@/lib/http";

/**
 * Trips opened on this device stay readable without a connection. The data lives in localStorage;
 * public/sw.js keeps the pages and scripts that show it. Maps and navigation still need a network.
 */
const PREFIX = "planpingo:offline:";
const OWNER_KEY = "planpingo:offline-owner";
const MAX_COPIES = 30;
const PAGE_CACHE = "planpingo-pages-v1";
const ASSET_CACHE = "planpingo-assets-v1";

interface OfflineCopy<T> {
  savedAt: number;
  /** Access that runs out, such as a 1-day code, also runs out offline */
  expiresAt?: string | null;
  data: T;
}

/** When the open page shows a stored copy, the time that copy was saved */
export const useOfflineStore = create<{ copySavedAt: number | null }>(() => ({ copySavedAt: null }));

export const showOfflineNotice = (copySavedAt: number | null) => useOfflineStore.setState({ copySavedAt });

const listCopies = () =>
  Object.keys(window.localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => {
      let savedAt = 0;
      try {
        savedAt = JSON.parse(window.localStorage.getItem(key) || "{}").savedAt || 0;
      } catch {
        // A broken entry counts as the oldest
      }
      return { key, savedAt };
    })
    .sort((a, b) => a.savedAt - b.savedAt);

export function readOfflineCopy<T>(id: string): OfflineCopy<T> | null {
  try {
    const copy = JSON.parse(window.localStorage.getItem(PREFIX + id) || "null") as OfflineCopy<T> | null;
    if (!copy?.data) return null;
    if (copy.expiresAt && new Date(copy.expiresAt).getTime() <= Date.now()) return null;
    return copy;
  } catch {
    return null;
  }
}

function saveOfflineCopy<T>(id: string, data: T, expiresAt?: string | null) {
  const value = JSON.stringify({ savedAt: Date.now(), expiresAt, data });
  try {
    const others = listCopies().filter((copy) => copy.key !== PREFIX + id);
    while (others.length >= MAX_COPIES) window.localStorage.removeItem(others.shift()!.key);
    for (;;) {
      try {
        window.localStorage.setItem(PREFIX + id, value);
        return;
      } catch {
        // Full: give up the oldest trip until this one fits
        const oldest = others.shift();
        if (!oldest) return;
        window.localStorage.removeItem(oldest.key);
      }
    }
  } catch {
    // Storage blocked
  }
}

export function clearOfflineCopies() {
  try {
    listCopies().forEach(({ key }) => window.localStorage.removeItem(key));
    window.localStorage.removeItem(OWNER_KEY);
  } catch {
    // ignore
  }
}

/** Drop the previous person's trips when someone else signs in on this device. */
export function claimOfflineCopies(owner: string) {
  try {
    const previous = window.localStorage.getItem(OWNER_KEY);
    if (previous && previous !== owner) clearOfflineCopies();
    window.localStorage.setItem(OWNER_KEY, owner);
  } catch {
    // ignore
  }
}

/** Who last signed in on this device; signing out clears it */
export function offlineOwner(): string | null {
  try {
    return window.localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

/** Keep this page and the files it loaded; moving between pages inside the app never requests them as documents. */
async function keepPage() {
  if (process.env.NODE_ENV !== "production" || !("caches" in window)) return;
  try {
    const pages = await caches.open(PAGE_CACHE);
    for (const path of Array.from(new Set([window.location.pathname, "/packets", "/"]))) {
      const response = await fetch(path, { headers: { Accept: "text/html" } });
      if (response.ok && !response.redirected) await pages.put(path, response);
    }
    const assets = await caches.open(ASSET_CACHE);
    const loaded = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => url.startsWith(`${window.location.origin}/_next/static/`));
    for (const url of Array.from(new Set(loaded))) {
      if (!(await assets.match(url))) await assets.add(url).catch(() => undefined);
    }
  } catch {
    // Offline viewing is a bonus; never let it disturb the page
  }
}

/** Load trip data, and fall back to the copy on this device when the server cannot be reached. */
export async function loadWithOfflineCopy<T>(
  id: string,
  load: () => Promise<T>,
  getExpiresAt?: (data: T) => string | null | undefined
): Promise<T> {
  try {
    const data = await load();
    if (data) {
      saveOfflineCopy(id, data, getExpiresAt?.(data));
      // Give the map and its markers time to load first
      window.setTimeout(keepPage, 4000);
    }
    showOfflineNotice(null);
    return data;
  } catch (error) {
    if (isNetworkError(error)) {
      const copy = readOfflineCopy<T>(id);
      if (copy) {
        showOfflineNotice(copy.savedAt);
        return copy.data;
      }
    } else if (error instanceof HttpError && [403, 404, 410].includes(error.status)) {
      // Deleted, made private, or locked again
      window.localStorage.removeItem(PREFIX + id);
    }
    throw error;
  }
}
