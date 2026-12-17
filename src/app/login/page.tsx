"use client";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { isSafeReturnTo } from "@/lib/loginHref";

// Where to go after signing in: ?returnTo=/path from the page that sent the visitor here
function readReturnTo(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return isSafeReturnTo(value) ? value : undefined;
}

export default function LoginPage() {
  const { loginWithRedirect, isAuthenticated, isLoading, error, getAccessTokenSilently } = useAuth0();
  const setToken = useAuthStore((state) => state.setToken);
  const { language, initialized: languageInitialized } = useLanguageStore();
  const t = useTranslation(language);

  const loginWithUiLocale = () =>
    loginWithRedirect({
      appState: { returnTo: readReturnTo() ?? "/packets" },
      authorizationParams: { ui_locales: getAuth0UiLocale(language) },
    });

  useEffect(() => {
    if (languageInitialized && !isLoading && !isAuthenticated && !error) {
      loginWithUiLocale();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [languageInitialized, isLoading, isAuthenticated, error, loginWithRedirect]);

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
            window.location.href = readReturnTo() ?? "/packets";
          }
        }
      }
    };

    finishLogin();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, getAccessTokenSilently, setToken]);

  if (error) {
    // The raw message is for debugging, not for the visitor
    console.error("Login failed:", error);
    const isZh = language === "zh";
    return (
      <div className="flex justify-center items-center h-full px-4">
        <div className="text-center max-w-md bg-white p-8 rounded-3xl border border-gray-200">
          <AlertCircle className="w-10 h-10 mx-auto mb-4 text-red-600" aria-hidden="true" />
          <h1 className="text-lg font-bold text-gray-900 mb-2">{isZh ? "没能登录" : "Could not sign you in"}</h1>
          <p className="text-sm text-gray-600 mb-6">
            {isZh
              ? "可能是登录页停留太久，或网络中断了。再试一次通常就好；一直不行请联系 l2025y@foxmail.com。"
              : "The sign-in page may have timed out, or the connection dropped. Trying again usually works; if not, write to l2025y@foxmail.com."}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              onClick={loginWithUiLocale}
              className="px-6 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {isZh ? "重新登录" : "Try again"}
            </button>
            <Link
              href="/?home=1"
              className="px-6 h-11 inline-flex items-center justify-center rounded-xl border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50"
            >
              {isZh ? "回到首页" : "Back to home"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Until Auth0 takes over, say where the visitor is going and why the address changes
  if (isLoading || (!isAuthenticated && !error)) {
    const isZh = language === "zh";
    return (
      <div className="flex justify-center items-center h-full px-4">
        <div className="text-center max-w-sm" role="status">
          <Loader2 className="w-9 h-9 mx-auto text-brand-600 animate-spin" aria-hidden="true" />
          <p className="mt-4 text-base font-semibold text-gray-900">
            {isLoading ? t.loading : isZh ? "正在打开登录页…" : "Opening the sign-in page…"}
          </p>
          <p className="mt-1.5 text-sm text-gray-500">
            {isZh
              ? "登录由 Auth0 提供，地址会暂时变成 auth0.com，登录后自动回来。"
              : "Sign-in is handled by Auth0, so the address briefly changes to auth0.com. You come back here afterwards."}
          </p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="text-center">
          <div className="relative inline-flex mb-4">
            <CheckCircle2 className="w-10 h-10 text-brand-600" />
          </div>
          <p className="text-lg font-medium text-gray-700">
            {t.redirecting}
          </p>
        </div>
      </div>
    );
  }
  return null;
} 