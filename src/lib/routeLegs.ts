// Generated routes are remembered by the two places they connect, not by list position.
// After stops are moved, removed or restored, only legs whose two ends are still neighbours
// stay valid; the rest must not be shown with the old line, distance or time.

type Location = { lng: string | number; lat: string | number };
type DayLike = { markers?: Array<{ location?: Location | null } | null> | null };

export interface RouteLeg<Stat> {
  geometry: any;
  dashed: boolean;
  stat: Stat;
  /** Whether the line was on the map after the last generation */
  line: boolean;
}

// ~1 m precision, so the same stop still matches after the server reformats its coordinates
const point = (loc?: Location | null) =>
  loc ? `${parseFloat(String(loc.lng)).toFixed(5)},${parseFloat(String(loc.lat)).toFixed(5)}` : "";

export const legKey = (from?: Location | null, to?: Location | null) => `${point(from)}>${point(to)}`;

/** Changes only when stops are added, removed, moved or reordered; not when text is edited. */
export const stopsSignature = (days: DayLike[]) =>
  days.map((day) => (day?.markers || []).map((m) => point(m?.location)).join(";")).join("|");

/** Match remembered legs to the current stop order. */
export function matchLegs<Stat>(days: DayLike[], legs: Map<string, RouteLeg<Stat>>) {
  const stats: Record<string, Stat> = {};
  const lines: Array<{ dayIndex: number; index: number; leg: RouteLeg<Stat> }> = [];
  days.forEach((day, dayIndex) => {
    const stops = day?.markers || [];
    for (let index = 0; index < stops.length - 1; index++) {
      const leg = legs.get(legKey(stops[index]?.location, stops[index + 1]?.location));
      if (!leg) continue;
      stats[`${dayIndex}-${index}`] = leg.stat;
      if (leg.line) lines.push({ dayIndex, index, leg });
    }
  });
  return { stats, lines };
}
