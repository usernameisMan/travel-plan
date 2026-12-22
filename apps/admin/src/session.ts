import { createAuth0Client, type Auth0Client } from "@auth0/auth0-spa-js";

// Same public SPA settings as apps/web (AuthProvider.tsx)
const AUTH0_DOMAIN = import.meta.env.VITE_AUTH0_DOMAIN || "planpingo.jp.auth0.com";
const AUTH0_CLIENT_ID = import.meta.env.VITE_AUTH0_CLIENT_ID || "JM6xKdyVXshdnMgz4GrOTYbvzysAWpHu";
const AUDIENCE = "https://travel-plan-api";

const STORAGE_KEY = "planpingo-admin-session";

export type AdminRole = "super" | "admin";

export interface AdminSession {
  token: string;
  expiresAt: string;
  admin: { email: string; role: AdminRole };
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

let clientPromise: Promise<Auth0Client> | null = null;

function auth0(): Promise<Auth0Client> {
  clientPromise ??= createAuth0Client({
    domain: AUTH0_DOMAIN,
    clientId: AUTH0_CLIENT_ID,
    // The Auth0 session is only used once, to get an admin token; nothing is kept in localStorage
    cacheLocation: "memory",
    authorizationParams: {
      redirect_uri: window.location.origin,
      audience: AUDIENCE,
      scope: "openid profile email",
    },
  });
  return clientPromise;
}

/** The admin token lives in sessionStorage only, so it ends with the tab */
export function loadSession(): AdminSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AdminSession;
    if (!session.token || new Date(session.expiresAt).getTime() <= Date.now() + 30_000) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function clearSession() {
  sessionStorage.removeItem(STORAGE_KEY);
}

export async function startLogin() {
  const client = await auth0();
  await client.loginWithRedirect({ authorizationParams: { prompt: "select_account" } });
}

export async function logout() {
  clearSession();
  const client = await auth0();
  await client.logout({ logoutParams: { returnTo: window.location.origin } });
}

/**
 * Finish an Auth0 redirect if there is one, then trade the Auth0 token for an admin token.
 * Resolves to null when the person has not signed in to Auth0 yet.
 */
export async function resumeLogin(): Promise<AdminSession | null> {
  const client = await auth0();
  const query = new URLSearchParams(window.location.search);
  if (query.has("code") && query.has("state")) {
    await client.handleRedirectCallback();
    window.history.replaceState({}, document.title, window.location.pathname);
  }
  if (!(await client.isAuthenticated())) return null;

  const auth0Token = await client.getTokenSilently();
  const resp = await fetch("/api/admin/session", {
    method: "POST",
    headers: { Authorization: `Bearer ${auth0Token}`, "Content-Type": "application/json" },
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok || !body?.success) {
    throw new ApiError(resp.status, body?.message || `登录失败（${resp.status}）`, body?.code);
  }
  const session = body.data as AdminSession;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

type Listener = () => void;
let onExpired: Listener | null = null;
export function onSessionExpired(listener: Listener | null) {
  onExpired = listener;
}

/** Calls /api/admin/* with the admin token; a rejected token ends the session */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const session = loadSession();
  if (!session) {
    onExpired?.();
    throw new ApiError(401, "登录已失效，请重新登录");
  }
  const resp = await fetch(`/api/admin${path}`, {
    method: init.method || "GET",
    headers: {
      Authorization: `Bearer ${session.token}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const body = await resp.json().catch(() => ({}));
  // Only requireAdmin's own 401 ends the session: a route the backend does not have yet falls through
  // to its Auth0 check, which also answers 401 but without this code
  if ((resp.status === 401 && body?.code === "ADMIN_SESSION_INVALID") || (resp.status === 403 && body?.code === "NOT_ADMIN")) {
    clearSession();
    onExpired?.();
  }
  if (!resp.ok || body?.success === false) {
    throw new ApiError(resp.status, body?.message || `请求失败（${resp.status}）`, body?.code);
  }
  return body as T;
}
