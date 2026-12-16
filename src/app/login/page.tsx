"use client";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";

export default function LoginPage() {
  const { loginWithRedirect, isAuthenticated, isLoading, error, getAccessTokenSilently } = useAuth0();
  const setToken = useAuthStore((state) => state.setToken);
  const { language, initialized: languageInitialized } = useLanguageStore();
  const t = useTranslation(language);

  const loginWithUiLocale = () =>
    loginWithRedirect({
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
            window.location.href = "/packets";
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
      <div className="flex justify-center items-center h-screen px-4">
        <div className="text-center max-w-md bg-white/90 backdrop-blur-md p-8 rounded-2xl shadow-xl border border-red-100">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center text-red-500 text-2xl">
            !
          </div>
          <h2 className="text-lg font-semibold text-gray-800 mb-2">
            {language === "zh" ? "登录遇到问题" : "Authentication Error"}
          </h2>
          <p className="text-sm text-gray-600 mb-6">{error.message}</p>
          <button
            onClick={loginWithUiLocale}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold shadow hover:opacity-90 transition"
          >
            {language === "zh" ? "重新登录" : "Try Again"}
          </button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-screen">
        <div className="text-center">
          <div className="relative inline-flex">
            <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
            <div className="relative animate-spin rounded-full h-16 w-16 border-4 border-purple-200 border-t-purple-600"></div>
          </div>
          <p className="mt-4 text-lg font-medium bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
            {t.loading}
          </p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="flex justify-center items-center h-screen">
        <div className="text-center">
          <div className="relative inline-flex mb-4">
            <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-50 animate-pulse"></div>
            <div className="relative w-16 h-16 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
              <span className="text-white text-2xl">✓</span>
            </div>
          </div>
          <p className="text-lg font-medium bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
            {t.redirecting}
          </p>
        </div>
      </div>
    );
  }
  return null;
} 