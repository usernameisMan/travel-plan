// Codes the creator copied or exported on this device. The server does not know which codes were
// handed out, so this is a local hint only: it warns before a grant uses up a code that may be sold.
const KEY = "planpingo:handed-out-codes";
const MAX_KEPT = 2000;

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

export function markCodesHandedOut(codes: string[]): void {
  if (codes.length === 0) return;
  try {
    const merged = Array.from(new Set([...read(), ...codes]));
    window.localStorage.setItem(KEY, JSON.stringify(merged.slice(-MAX_KEPT)));
  } catch {
    // Storage full or blocked: the warning is a convenience, nothing breaks without it
  }
}

export function wasCodeHandedOut(code: string): boolean {
  return read().includes(code);
}
