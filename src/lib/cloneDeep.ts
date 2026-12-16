/**
 * Deep copy for plain JSON-like data (itinerary days and stops).
 * Replaces lodash.cloneDeep, which pulled the whole library into the editor.
 */
export function cloneDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
    const copy: Record<string, unknown> = {};
    Object.keys(value).forEach((key) => {
      copy[key] = cloneDeep((value as Record<string, unknown>)[key]);
    });
    return copy as T;
  }
  return value;
}
