import type { RedirectLoginOptions } from "@auth0/auth0-react";
import { getAuth0UiLocale } from "@/store/languageStore";
import { isSafeReturnTo } from "@/lib/loginHref";

type Language = Parameters<typeof getAuth0UiLocale>[0];
type LoginWithRedirect = (options?: RedirectLoginOptions) => Promise<void>;

const RETURN_TO_KEY = "ppg-login-return-to";

/**
 * Sends the visitor straight to Auth0 and back to `returnTo` afterwards (query included, so a
 * typed prompt survives). `replace` drops the current page from history, so Back on the Auth0
 * page does not land on a page that would only send the visitor to Auth0 again. `signUp` opens
 * Auth0's sign-up form instead of the sign-in one (it links to sign-in for existing accounts).
 */
export function startLogin(
  loginWithRedirect: LoginWithRedirect,
  {
    returnTo,
    language,
    replace = false,
    signUp = false,
  }: { returnTo?: string; language: Language; replace?: boolean; signUp?: boolean }
) {
  const target = isSafeReturnTo(returnTo) ? returnTo : "/packets";
  try {
    sessionStorage.setItem(RETURN_TO_KEY, target);
  } catch {
    // private mode: the retry after an error just goes to the default page
  }
  return loginWithRedirect({
    appState: { returnTo: target },
    authorizationParams: {
      ui_locales: getAuth0UiLocale(language),
      ...(signUp ? { screen_hint: "signup" } : {}),
    },
    ...(replace ? { openUrl: (url: string) => window.location.replace(url) } : {}),
  });
}

/** Where the last login attempt meant to return to; used to retry after Auth0 reports an error */
export function readLastLoginReturnTo(): string | undefined {
  try {
    const value = sessionStorage.getItem(RETURN_TO_KEY);
    return isSafeReturnTo(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
