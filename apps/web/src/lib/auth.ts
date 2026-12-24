import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";
import { getLoginHref, isSafeReturnTo } from "@/lib/loginHref";
import { clearSavedPhoneSession, getPhoneToken, hasSavedPhoneSession, usePhoneSession } from "@/lib/phoneSession";

/**
 * The app's one way to sign in. Only this file and AuthProvider know the login providers (ESLint
 * enforces it for Auth0), so another way to sign in is added here instead of on every page.
 *
 * Two kinds of session: a phone number and a texted code (lib/phoneSession, our own backend) and Auth0.
 * Chinese pages open our phone form on /login, which also leads to Auth0; English pages go to Auth0.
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
  /** Go to Auth0 whatever the language; only /login needs it, everything else leaves the choice to login() */
  auth0?: boolean;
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

const startsWithPhone = () => useLanguageStore.getState().language === "zh";

/** The returned functions keep their identity between renders, so they are safe in effect deps. */
export function useAuth(): Auth {
  const phoneUser = usePhoneSession((state) => state.session?.user);
  const phoneLoaded = usePhoneSession((state) => state.loaded);
  const hasPhoneSession = Boolean(phoneUser);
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
      hasPhoneSession ? getPhoneToken(fresh) : getAccessTokenSilently({ cacheMode: fresh ? "off" : "on" }),
    [hasPhoneSession, getAccessTokenSilently]
  );

  const login = useCallback(
    async ({ returnTo, replace = false, signUp = false, auth0 = false }: LoginOptions = {}) => {
      const target = isSafeReturnTo(returnTo) ? returnTo : "/packets";
      if (!auth0 && startsWithPhone()) {
        // The phone form signs up and signs in alike
        if (replace) window.location.replace(getLoginHref(target));
        else window.location.assign(getLoginHref(target));
        return;
      }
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

  const logout = useCallback(async () => {
    if (hasPhoneSession) {
      clearSavedPhoneSession();
      window.location.assign("/");
      return;
    }
    await endSession({ logoutParams: { returnTo: window.location.origin } });
  }, [hasPhoneSession, endSession]);

  return {
    isAuthenticated: hasPhoneSession || (phoneLoaded && isAuthenticated),
    isLoading: !phoneLoaded || (!hasPhoneSession && isLoading),
    user: phoneUser ?? user,
    error,
    getToken,
    login,
    logout,
  };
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
  if (hasSavedPhoneSession()) return true;
  try {
    return Object.keys(window.localStorage).some((key) => key.startsWith(SAVED_SESSION_PREFIX));
  } catch {
    return false;
  }
}

/** Drop a dead saved session, so the visitor is not stuck looking signed in */
export function clearSavedSession() {
  clearSavedPhoneSession();
  try {
    Object.keys(window.localStorage).forEach((key) => {
      if (key.startsWith(SAVED_SESSION_PREFIX)) window.localStorage.removeItem(key);
    });
  } catch {
    // storage is blocked: nothing was saved
  }
}
