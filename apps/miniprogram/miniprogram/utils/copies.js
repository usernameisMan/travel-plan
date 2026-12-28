// Routes opened on this phone: they stay readable without a connection and make up "recently viewed".
// Only routes whose stops this reader may see are kept, and a pass that runs out also runs out here.
const { read, remove, write } = require("./storage");

const LIST_KEY = "routeCopies";
const copyKey = (id) => `routeCopy:${id}`;
// WeChat gives a mini program 10 MB; twenty routes stay far below that
const MAX_COPIES = 20;

const expired = (expiresAt) => Boolean(expiresAt) && expiresAt <= Date.now();

function removeCopy(id) {
  remove(copyKey(id));
  write(LIST_KEY, read(LIST_KEY, []).filter((entry) => entry.id !== String(id)));
}

/** Newest first, without the ones whose access ran out: those are deleted here */
function listCopies() {
  const entries = read(LIST_KEY, []);
  entries.filter((entry) => expired(entry.expiresAt)).forEach((entry) => removeCopy(entry.id));
  return entries.filter((entry) => !expired(entry.expiresAt));
}

function saveCopy(route, itineraryDays) {
  const id = String(route.id);
  const savedAt = Date.now();
  const others = listCopies().filter((entry) => entry.id !== id);
  others.splice(MAX_COPIES - 1).forEach((entry) => remove(copyKey(entry.id)));
  if (!write(copyKey(id), { savedAt, route, itineraryDays })) {
    removeCopy(id);
    return;
  }
  write(LIST_KEY, [{ id, name: route.name, expiresAt: route.expiresAt }, ...others]);
}

/** { savedAt, route, itineraryDays }, or null when there is none this reader may still see */
function readCopy(id) {
  const copy = read(copyKey(id), null);
  if (!copy || !copy.route) return null;
  if (expired(copy.route.expiresAt)) {
    removeCopy(id);
    return null;
  }
  return copy;
}

/** The next person signed in on this phone must not find routes only the last one unlocked */
function clearCopies() {
  read(LIST_KEY, []).forEach((entry) => remove(copyKey(entry.id)));
  remove(LIST_KEY);
}

module.exports = { clearCopies, listCopies, readCopy, removeCopy, saveCopy };
