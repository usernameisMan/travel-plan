/** Same-site path only: blocks "//evil.com" and "/\evil.com", and never loops back to /login */
export function isSafeReturnTo(value: unknown): value is string {
  return typeof value === "string" && /^\/(?![\/\\])/.test(value) && !value.startsWith("/login");
}

/** The /login page with where to come back to after signing in */
export function getLoginHref(returnTo?: string): string {
  return isSafeReturnTo(returnTo) ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login";
}

/** The current page, query included, so a prompt or code in the URL survives the round trip */
export function currentPath(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`;
}
