"use client";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { isSafeReturnTo } from "@/lib/loginHref";
import { readLastLoginReturnTo, startLogin } from "@/lib/startLogin";

/** How long the hand-off to Auth0 may take before the visitor gets buttons to act on */
const FALLBACK_DELAY_MS = 3000;

// Where to go after signing in: ?returnTo=/path from the page that sent the visitor here
function readReturnTo(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return isSafeReturnTo(value) ? value : undefined;
}

/** Auth0's error code when the callback failed; AuthProvider sends the visitor here with ?error=… */
function readCallbackError(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("error");
}

/** A short name for where the visitor goes next, so the status line can say it */
function describeDestination(path: string, isZh: boolean): string {
  if (path.startsWith("/createTravelPlan")) return isZh ? "路线编辑器" : "the route editor";
  if (path.startsWith("/packets")) return isZh ? "我的旅行计划" : "My Travel Plans";
  if (path.startsWith("/travelPlans")) return isZh ? "精选路线" : "Routes";
  if (path.startsWith("/creator")) return isZh ? "分享码管理" : "Access codes";
  if (path.startsWith("/credits")) return isZh ? "购买积分" : "Credits";
  return isZh ? "刚才的页面" : "the page you were on";
}

const primaryButtonClass =
  "px-6 h-11 inline-flex items-center justify-center rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2";
const secondaryButtonClass =
  "px-6 h-11 inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2";

export default function LoginPage() {
  const { loginWithRedirect, isAuthenticated, isLoading, error, getAccessTokenSilently } = useAuth0();
  const setToken = useAuthStore((state) => state.setToken);
  const { language, initialized: languageInitialized } = useLanguageStore();
  const isZh = language === "zh";

  // Read after mount (the server render has no URL); it never changes while this page is open
  const [query, setQuery] = useState<{ callbackError: string | null; returnTo: string } | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    const callbackError = readCallbackError();
    setQuery({
      callbackError,
      returnTo: readReturnTo() ?? (callbackError ? readLastLoginReturnTo() : undefined) ?? "/packets",
    });
  }, []);

  const callbackError = query?.callbackError ?? null;
  const returnTo = query?.returnTo ?? "/packets";

  // replace: Back on the Auth0 page returns to the page before /login, not to this spinner
  const login = () => startLogin(loginWithRedirect, { returnTo, language, replace: true });

  const hasError = Boolean(error || callbackError);

  useEffect(() => {
    if (startedRef.current || !query) return;
    if (languageInitialized && !isLoading && !isAuthenticated && !hasError) {
      startedRef.current = true;
      login();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, languageInitialized, isLoading, isAuthenticated, hasError]);

  // If the hand-off stalls, or the page comes back from the back-forward cache with the spinner
  // frozen, offer buttons instead of spinning forever
  useEffect(() => {
    const timer = window.setTimeout(() => setShowFallback(true), FALLBACK_DELAY_MS);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setShowFallback(true);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const finishLogin = async () => {
      if (isAuthenticated) {
        try {
          const token = await getAccessTokenSilently();
          if (!cancelled) {
            setToken(token);
          }
        } catch (err) {
          console.error('Failed to get access token:', err);
        } finally {
          if (!cancelled && typeof window !== "undefined") {
            // replace: Back from the destination skips this page
            window.location.replace(readReturnTo() ?? "/packets");
          }
        }
      }
    };

    finishLogin();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, getAccessTokenSilently, setToken]);

  if (hasError && !isAuthenticated) {
    // The raw message is for debugging, not for the visitor
    console.error("Login failed:", error ?? callbackError);
    const denied = callbackError === "access_denied";
    return (
      <div className="flex justify-center items-center h-full px-4">
        <div className="text-center max-w-md bg-white p-8 rounded-3xl border border-gray-200" role="alert">
          <AlertCircle className="w-10 h-10 mx-auto mb-4 text-red-600" aria-hidden="true" />
          <h1 className="text-lg font-bold text-gray-900 mb-2 text-balance">
            {denied ? (isZh ? "登录没有完成" : "Sign-in was not completed") : isZh ? "没能登录" : "Could not sign you in"}
          </h1>
          <p className="text-sm text-gray-600 mb-6">
            {denied
              ? isZh
                ? "登录被取消了，或者这个账号暂时不能登录。可以再试一次，换个账号也行；一直不行请联系 l2025y@foxmail.com。"
                : "Sign-in was cancelled, or this account cannot sign in right now. Try again, or use another account; if it keeps failing, write to l2025y@foxmail.com."
              : isZh
              ? "可能是登录页停留太久，或网络中断了。再试一次通常就好；一直不行请联系 l2025y@foxmail.com。"
              : "The sign-in page may have timed out, or the connection dropped. Trying again usually works; if not, write to l2025y@foxmail.com."}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button type="button" onClick={login} className={primaryButtonClass}>
              {isZh ? "重新登录" : "Try again"}
            </button>
            <Link href="/?home=1" className={secondaryButtonClass}>
              {isZh ? "回到首页" : "Back to home"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="flex justify-center items-center h-full px-4">
        <div className="text-center max-w-sm" role="status">
          <CheckCircle2 className="w-10 h-10 mx-auto mb-4 text-brand-600" aria-hidden="true" />
          <p className="text-base font-semibold text-gray-900">
            {isZh
              ? `已登录，正在打开${describeDestination(returnTo, true)}…`
              : `Signed in. Opening ${describeDestination(returnTo, false)}…`}
          </p>
        </div>
      </div>
    );
  }

  // Until Auth0 takes over, say where the visitor is going and why the address changes
  return (
    <div className="flex justify-center items-center h-full px-4">
      <div className="text-center max-w-sm">
        <div role="status">
          <Loader2 className="w-9 h-9 mx-auto text-brand-600 animate-spin" aria-hidden="true" />
          <p className="mt-4 text-base font-semibold text-gray-900">
            {isZh ? "正在打开 Auth0 登录页…" : "Opening the Auth0 sign-in page…"}
          </p>
          <p className="mt-1.5 text-sm text-gray-500">
            {!query
              ? null
              : isZh
              ? `地址会暂时变成 auth0.com，登录后回到${describeDestination(returnTo, true)}。`
              : `The address briefly changes to auth0.com; afterwards you come back to ${describeDestination(returnTo, false)}.`}
          </p>
        </div>
        {showFallback && (
          <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
            <button type="button" onClick={login} className={primaryButtonClass}>
              {isZh ? "没有跳转？去登录" : "Not moving? Sign in"}
            </button>
            <Link href="/?home=1" className={secondaryButtonClass}>
              {isZh ? "回到首页" : "Back to home"}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
