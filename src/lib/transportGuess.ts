/**
 * Starting travel mode for a route, read from its own title and summary. A route described as
 * "坐地铁" should not open on driving times. Falls back to driving, the only mode that always routes.
 */
export function guessTransportMode(text: string): "driving" | "transit" | "walking" | "cycling" {
  const t = text.toLowerCase();
  if (/公交|地铁|轨道|transit|metro|subway|\bbus\b/.test(t)) return "transit";
  if (/骑行|单车|自行车|cycling|\bbike\b/.test(t)) return "cycling";
  if (/步行|徒步|citywalk|city walk|walking|on foot/.test(t)) return "walking";
  return "driving";
}
