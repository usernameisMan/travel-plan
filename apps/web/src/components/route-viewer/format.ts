/** Shared number and label formats for every route viewer, so the same leg reads the same everywhere */

export function formatDistance(meters: number, isZh: boolean): string {
  if (meters < 1000) return isZh ? `${Math.round(meters)} 米` : `${Math.round(meters)} m`;
  const km = (meters / 1000).toFixed(1);
  return isZh ? `${km} 公里` : `${km} km`;
}

export function formatDuration(seconds: number, isZh: boolean): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return isZh ? `${mins} 分钟` : `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (isZh) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

/** Day tabs always use one format; the creator's own day name shows as the heading instead */
export const dayTabLabel = (index: number, isZh: boolean) => (isZh ? `第 ${index + 1} 天` : `Day ${index + 1}`);

const GENERIC_DAY_NAME = /^(第\s*[0-9一二三四五六七八九十]+\s*天|day\s*\d+|d\d+|\d+)$/i;

/** The creator's name for a day when it says more than the tab already does ("第1天" says nothing new) */
export function customDayName(name: string | undefined | null): string | null {
  const raw = (name || "").trim();
  if (!raw || GENERIC_DAY_NAME.test(raw)) return null;
  return raw;
}

/** "12/18 14:00": short enough for a header chip on a phone */
export function formatShortEnd(expiresAt: string, isZh: boolean): string {
  const d = new Date(expiresAt);
  const time = d.toLocaleTimeString(isZh ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

export const stopCount = (count: number, isZh: boolean) =>
  isZh ? `${count} 站` : `${count} stop${count === 1 ? "" : "s"}`;

export const dayCount = (count: number, isZh: boolean) =>
  isZh ? `${count} 天` : `${count} day${count === 1 ? "" : "s"}`;
