"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { offlineOwner } from "@/lib/offlineTrips";
import {
  GUEST,
  adoptGuestStamps,
  mergeServerStamps,
  pendingChanges,
  readStamps,
  stampKey,
  toggleStamp,
  writeStamps,
} from "@/lib/stopStamps";
import { useAuthStore } from "@/store/authStore";
import type { ViewerDay } from "./types";

/** Stamps made within this time of each other go out as one request */
const SYNC_DELAY_MS = 3000;

export interface StopStamps {
  /** False until it is known whose stamps to show */
  ready: boolean;
  /** Signed out: the stamps stay on this device */
  isGuest: boolean;
  isStamped: (stopId: string) => boolean;
  toggle: (stopId: string) => void;
  /** Stops of the route that carry a stamp, and all its stops */
  done: number;
  total: number;
}

/**
 * The reader's "been here" stamps on one route. Use it only where the route is unlocked. The account is
 * read once per visit; stamps are sent a few seconds after the last one, or when the page is left.
 */
export function useStopStamps(routeId: string, days: ViewerDay[]): StopStamps {
  const { user, isLoading } = useAuth0();
  const hasToken = useAuthStore((s) => Boolean(s.token));
  const sub = user?.sub ?? null;

  const [owner, setOwner] = useState<string | null>(null);
  const [stamped, setStamped] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (isLoading) return;
    if (sub) adoptGuestStamps(sub, routeId);
    // Without a connection the session may not load: keep showing the stamps of whoever used this device
    const next = sub ?? (navigator.onLine ? null : offlineOwner()) ?? GUEST;
    setOwner(next);
    setStamped(new Set(readStamps(next, routeId).stamped));
  }, [isLoading, sub, routeId]);

  // The same route open in another tab
  useEffect(() => {
    if (!owner) return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === stampKey(owner, routeId)) setStamped(new Set(readStamps(owner, routeId).stamped));
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [owner, routeId]);

  // Set while the signed-in reader's stamps can be sent; stamping asks it for a sync
  const scheduleRef = useRef<(() => void) | null>(null);
  const canSync = Boolean(sub && hasToken && owner === sub);

  useEffect(() => {
    if (!canSync || !sub) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let changedMeanwhile = false;
    let closed = false;

    const sync = async ({ read = false, leaving = false } = {}) => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (inFlight) {
        changedMeanwhile = true;
        return;
      }
      const sent = readStamps(sub, routeId);
      const changes = pendingChanges(sent);
      const hasChanges = changes.add.length > 0 || changes.remove.length > 0;
      if (!hasChanges && !read) return;

      inFlight = true;
      try {
        const path = `/api/stamps/${routeId}`;
        // Sending changes returns the merged list too, so opening a route is always a single request
        const res = hasChanges
          ? await http.post<{ data?: { stopIds?: string[] } }>(path, changes, { keepalive: leaving })
          : await http.get<{ data?: { stopIds?: string[] } }>(path);
        if (Array.isArray(res?.data?.stopIds)) {
          const merged = mergeServerStamps(readStamps(sub, routeId), sent, res.data.stopIds);
          writeStamps(sub, routeId, merged);
          if (!closed) setStamped(new Set(merged.stamped));
        }
      } catch {
        // Offline, or a backend without stamps yet: they stay on this device and go out next time
      } finally {
        inFlight = false;
        if (changedMeanwhile && !closed) schedule();
        changedMeanwhile = false;
      }
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => sync(), SYNC_DELAY_MS);
    };

    const handleLeave = () => {
      if (timer && document.visibilityState === "hidden") sync({ leaving: true });
    };
    const handleOnline = () => sync();

    scheduleRef.current = schedule;
    sync({ read: true });
    // "visibilitychange" is the last event a phone browser reliably sends
    document.addEventListener("visibilitychange", handleLeave);
    window.addEventListener("online", handleOnline);
    return () => {
      closed = true;
      scheduleRef.current = null;
      document.removeEventListener("visibilitychange", handleLeave);
      window.removeEventListener("online", handleOnline);
      if (timer) sync({ leaving: true });
    };
  }, [canSync, sub, routeId]);

  const toggle = useCallback(
    (stopId: string) => {
      if (!owner) return;
      setStamped(new Set(toggleStamp(owner, routeId, stopId).stamped));
      scheduleRef.current?.();
    },
    [owner, routeId]
  );

  const isStamped = useCallback((stopId: string) => stamped.has(stopId), [stamped]);

  const { done, total } = useMemo(() => {
    const ids = days.flatMap((day) => day.stops.map((stop) => stop.id));
    return { done: ids.filter((id) => stamped.has(id)).length, total: ids.length };
  }, [days, stamped]);

  return { ready: owner !== null, isGuest: owner === GUEST, isStamped, toggle, done, total };
}
