"use client";
import { useEffect, useLayoutEffect } from "react";
import { Auth0Provider, useAuth0, type AppState } from "@auth0/auth0-react";
import TokenGuard from "@/components/TokenGuard";
import { keepLoadingUntilReload } from "@/lib/appLoading";
import { isSafeReturnTo } from "@/lib/loginHref";

// Auth0 always returns to the site root; send the user back to the page that started the login
function handleRedirectCallback(appState?: AppState) {
  const returnTo = appState?.returnTo;
  if (isSafeReturnTo(returnTo)) {
    keepLoadingUntilReload();
    window.history.replaceState({}, document.title, returnTo);
    window.location.replace(returnTo);
    return;
  }
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Layout effects do nothing on the server and React warns about them there
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Auth0 reports a failed or cancelled login by returning to the site root with ?error=…&state=….
 * The SDK records the error but leaves the visitor on the home page with nothing said, so hand it
 * to the error card on /login. replace() also drops the error query from the address and history.
 */
function CallbackErrorRedirect() {
  const { isLoading, error } = useAuth0();
  // A layout effect placed before the app, so the loading sign stays up instead of the home page flashing
  useBrowserLayoutEffect(() => {
    if (isLoading || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error");
    if (!code || !params.has("state")) return;
    keepLoadingUntilReload();
    window.location.replace(`/login?error=${encodeURIComponent(code)}`);
  }, [isLoading, error]);
  return null;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const domain = process.env.NEXT_PUBLIC_AUTH0_DOMAIN || "dev-jm3p0fl7ukqun2o5.us.auth0.com";
  const clientId = process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID || "SdCXKYIoR8oRbxZl7FzNKh6giVdxAhSm";

  if (!domain || !clientId) {
    console.error('Auth0 configuration missing. Please check environment variables.');
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Configuration Error</h2>
          <p className="text-gray-600">Authentication is not properly configured.</p>
        </div>
      </div>
    );
  }

  return (
    <Auth0Provider
      domain={domain}
      clientId={clientId}
      authorizationParams={{
        redirect_uri: typeof window !== "undefined" ? window.location.origin : "",
        audience: "https://travel-plan-api",
        scope: "openid profile email offline_access",
      }}
      onRedirectCallback={handleRedirectCallback}
      cacheLocation="localstorage"
      useRefreshTokens={true}
      useRefreshTokensFallback={true}
    >
      <CallbackErrorRedirect />
      <TokenGuard>
        {children}
      </TokenGuard>
    </Auth0Provider>
  );
} 