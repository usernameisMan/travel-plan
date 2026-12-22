/**
 * "Been here" stamps a reader puts on the stops of a route. Every change is written to this device
 * first, then sent to the account in batches (components/route-viewer/useStopStamps.ts), so stamping
 * works offline and on a backend that has no /api/stamps yet.
 */
const PREFIX = "planpingo:stamps:";

/** Owner of the stamps made while signed out */
export const GUEST = "guest";

export interface StampRecord {
  /** Stop ids stamped, as this device shows them */
  stamped: string[];
  /** Stop ids the account had at the last sync; whatever differs from `stamped` still has to be sent */
  synced: string[];
}

export const stampKey = (owner: string, routeId: string) => `${PREFIX}${owner}:${routeId}`;

// Used when the browser blocks storage: the stamps then last as long as the page
const memory = new Map<string, StampRecord>();

const idList = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];

export function readStamps(owner: string, routeId: string): StampRecord {
  const key = stampKey(owner, routeId);
  const kept = memory.get(key);
  if (kept) return kept;
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) || "null");
    return { stamped: idList(raw?.stamped), synced: idList(raw?.synced) };
  } catch {
    return { stamped: [], synced: [] };
  }
}

export function writeStamps(owner: string, routeId: string, record: StampRecord) {
  const key = stampKey(owner, routeId);
  try {
    if (record.stamped.length || record.synced.length) window.localStorage.setItem(key, JSON.stringify(record));
    else window.localStorage.removeItem(key);
    memory.delete(key);
  } catch {
    memory.set(key, record);
  }
}

const without = (list: string[], drop: string[]) => {
  const dropped = new Set(drop);
  return list.filter((id) => !dropped.has(id));
};

const union = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));

/** What the account does not know yet. Stamping and undoing before a sync leaves nothing to send. */
export function pendingChanges(record: StampRecord) {
  return { add: without(record.stamped, record.synced), remove: without(record.synced, record.stamped) };
}

/** Stamp or un-stamp one stop on this device */
export function toggleStamp(owner: string, routeId: string, stopId: string): StampRecord {
  const record = readStamps(owner, routeId);
  const stamped = record.stamped.includes(stopId) ? without(record.stamped, [stopId]) : [...record.stamped, stopId];
  const next = { ...record, stamped };
  writeStamps(owner, routeId, next);
  return next;
}

/**
 * Take over the account's list after a request. `sent` is the record the request was built from: stamps
 * made or undone while it was on its way are laid over the answer and go out with the next one.
 */
export function mergeServerStamps(now: StampRecord, sent: StampRecord, server: string[]): StampRecord {
  const addedSince = without(now.stamped, sent.stamped);
  const removedSince = without(sent.stamped, now.stamped);
  return { stamped: without(union(server, addedSince), removedSince), synced: server };
}

/**
 * Stamps made before signing in join the account that signs in: both sets count. The guest copy is
 * cleared right away, so a second account on this device does not get them too.
 */
export function adoptGuestStamps(owner: string, routeId: string) {
  const guest = readStamps(GUEST, routeId);
  if (!guest.stamped.length) return;
  const record = readStamps(owner, routeId);
  writeStamps(owner, routeId, { ...record, stamped: union(record.stamped, guest.stamped) });
  writeStamps(GUEST, routeId, { stamped: [], synced: [] });
}
