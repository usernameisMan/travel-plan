// "Been here" stamps a reader puts on the stops of a route. Every change is kept on the phone first and
// sent to the account afterwards, so stamping works offline and before signing in. Same rules as
// apps/web/src/lib/stopStamps.ts; WeChat already keeps storage apart per WeChat user, so no owner here.
const { hasSession, requestSignedIn } = require("./api");
const { read, remove, write } = require("./storage");

const key = (routeId) => `stamps:${routeId}`;
const without = (list, drop) => list.filter((id) => !drop.includes(id));
const union = (a, b) => Array.from(new Set(a.concat(b)));

/** stamped: as this phone shows them; synced: what the account had at the last sync */
function readStamps(routeId) {
  const record = read(key(routeId), {});
  return { stamped: record.stamped || [], synced: record.synced || [] };
}

function writeStamps(routeId, record) {
  if (record.stamped.length || record.synced.length) write(key(routeId), record);
  else remove(key(routeId));
}

/** Stamps one stop or takes its stamp back; returns the stop ids stamped now */
function toggleStamp(routeId, stopId) {
  const { stamped, synced } = readStamps(routeId);
  const next = stamped.includes(stopId) ? without(stamped, [stopId]) : stamped.concat(stopId);
  writeStamps(routeId, { stamped: next, synced });
  return next;
}

/** Sends what the account does not know yet and takes over its list. Does nothing when signed out. */
async function syncStamps(routeId) {
  if (!hasSession()) return;
  const sent = readStamps(routeId);
  const add = without(sent.stamped, sent.synced);
  const undone = without(sent.synced, sent.stamped);
  const path = `/api/stamps/${routeId}`;
  const { data } =
    add.length || undone.length
      ? await requestSignedIn(path, { method: "POST", data: { add, remove: undone } })
      : await requestSignedIn(path);
  // Changes made while the request was on its way are laid over the answer and go out with the next one
  const now = readStamps(routeId);
  const addedSince = without(now.stamped, sent.stamped);
  const removedSince = without(sent.stamped, now.stamped);
  writeStamps(routeId, { stamped: without(union(data.stopIds, addedSince), removedSince), synced: data.stopIds });
}

module.exports = { readStamps, syncStamps, toggleStamp };
