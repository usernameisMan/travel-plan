"use client";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect } from "react";
import { CheckCircle2 } from "lucide-react";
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
    return (
      <div className="flex justify-center items-center h-full px-4">
        <div className="text-center max-w-md bg-white p-8 rounded-3xl border border-red-100">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center text-red-500 text-2xl">
            !
          </div>
          <h2 className="text-lg font-semibold text-gray-800 mb-2">
            {language === "zh" ? "登录遇到问题" : "Authentication Error"}
          </h2>
          <p className="text-sm text-gray-600 mb-6">{error.message}</p>
          <button
            onClick={loginWithUiLocale}
            className="px-6 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {language === "zh" ? "重新登录" : "Try Again"}
          </button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="text-center">
          <div className="relative inline-flex">
            <div className="animate-spin rounded-full h-10 w-10 border-4 border-brand-200 border-t-brand-600"></div>
          </div>
          <p className="mt-4 text-lg font-medium text-gray-700">
            {t.loading}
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