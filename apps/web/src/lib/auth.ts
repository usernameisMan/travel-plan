import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { isSafeReturnTo } from "@/lib/loginHref";

/**
 * The app's one way to sign in. Only this file and AuthProvider know the login provider (ESLint
 * enforces it), so another way to sign in is added here instead of on every page.
 */

export interface AuthUser {
  /** Login identity, the user_id the backend stores */
  sub?: string;
  name?: string;
  nickname?: string;
  email?: string;
  picture?: string;
}

export interface LoginOptions {
  /** Same-site path to come back to, query included so a typed prompt survives; defaults to My routes */
  returnTo?: string;
  /** Drop the current page from history, so Back does not land on a page that starts the login again */
  replace?: boolean;
  /** Open the sign-up form instead of the sign-in one (it links to sign-in for existing accounts) */
  signUp?: boolean;
}

export interface Auth {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: AuthUser | undefined;
  /** The last login attempt failed */
  error: Error | undefined;
  /** API token, from the cache while it is valid; `fresh` always asks for a new one */
  getToken: (options?: { fresh?: boolean }) => Promise<string>;
  login: (options?: LoginOptions) => Promise<void>;
  /** Ends the session and leaves for the home page */
  logout: () => Promise<void>;
}

const RETURN_TO_KEY = "ppg-login-return-to";
const SAVED_SESSION_PREFIX = "@@auth0spajs@@";

/** The returned functions keep their identity between renders, so they are safe in effect deps. */
export function useAuth(): Auth {
  const {
    isAuthenticated,
    isLoading,
    user,
    error,
    getAccessTokenSilently,
    loginWithRedirect,
    logout: endSession,
  } = useAuth0();

  const getToken = useCallback(
    ({ fresh = false }: { fresh?: boolean } = {}) =>
      getAccessTokenSilently({ cacheMode: fresh ? "off" : "on" }),
    [getAccessTokenSilently]
  );

  const login = useCallback(
    ({ returnTo, replace = false, signUp = false }: LoginOptions = {}) => {
      const target = isSafeReturnTo(returnTo) ? returnTo : "/packets";
      try {
        sessionStorage.setItem(RETURN_TO_KEY, target);
      } catch {
        // private mode: the retry after an error just goes to the default page
      }
      return loginWithRedirect({
        appState: { returnTo: target },
        authorizationParams: {
          ui_locales: getAuth0UiLocale(useLanguageStore.getState().language),
          ...(signUp ? { screen_hint: "signup" } : {}),
        },
        ...(replace ? { openUrl: (url: string) => window.location.replace(url) } : {}),
      });
    },
    [loginWithRedirect]
  );

  const logout = useCallback(
    () => endSession({ logoutParams: { returnTo: window.location.origin } }),
    [endSession]
  );

  return { isAuthenticated, isLoading, user, error, getToken, login, logout };
}

/** Where the last login attempt meant to return to; used to retry after the login reports an error */
export function readLastLoginReturnTo(): string | undefined {
  try {
    const value = sessionStorage.getItem(RETURN_TO_KEY);
    return isSafeReturnTo(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** getToken failed because the session itself is over, as opposed to the login service being unreachable */
export function isSessionOver(error: any): boolean {
  return (
    ["login_required", "consent_required", "invalid_grant", "missing_refresh_token"].includes(error?.error) ||
    String(error?.message || "").includes("Missing Refresh Token")
  );
}

/** A session is saved in this browser, so the visitor will probably turn out to be signed in */
export function hasSavedSession(): boolean {
  try {
    return Object.keys(window.localStorage).some((key) => key.startsWith(SAVED_SESSION_PREFIX));
  } catch {
    return false;
  }
}

/** Drop a dead saved session, so the visitor is not stuck looking signed in */
export function clearSavedSession() {
  try {
    Object.keys(window.localStorage).forEach((key) => {
      if (key.startsWith(SAVED_SESSION_PREFIX)) window.localStorage.removeItem(key);
    });
  } catch {
    // storage is blocked: nothing was saved
  }
}
