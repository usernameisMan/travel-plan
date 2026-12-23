// The day a reader sets off on a route, so each day of it gets a real date. Kept on the phone only.
const { read, remove, write } = require("./storage");

const key = (routeId) => `departure:${routeId}`;
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const pad = (n) => String(n).padStart(2, "0");

/** YYYY-MM-DD in the phone's own time zone, as the date picker uses it */
const toDateText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const readDeparture = (routeId) => read(key(routeId), "");

function writeDeparture(routeId, date) {
  if (date) write(key(routeId), date);
  else remove(key(routeId));
}

/** Adds `date` (12月25日 周五), `shortDate` (12/25) and `isToday` to each day; empty without a departure */
function withDates(days, departure) {
  const today = toDateText(new Date());
  const [year, month, date] = departure.split("-").map(Number);
  return days.map((day) => {
    if (!departure) return { ...day, date: "", shortDate: "", isToday: false };
    const d = new Date(year, month - 1, date + day.index);
    return {
      ...day,
      date: `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}`,
      shortDate: `${d.getMonth() + 1}/${d.getDate()}`,
      isToday: toDateText(d) === today,
    };
  });
}

module.exports = { readDeparture, toDateText, withDates, writeDeparture };
