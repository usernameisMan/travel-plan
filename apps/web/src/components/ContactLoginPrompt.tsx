"use client";

import React from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { getAuth0UiLocale, useLanguageStore } from "@/store/languageStore";

/**
 * Creator contact info is only sent to signed-in users; visitors see this sign-in link in its place.
 * Renders nothing once signed in.
 */
export function ContactLoginPrompt({ className }: { className?: string }) {
  const { isAuthenticated, isLoading, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  if (isLoading || isAuthenticated) return null;

  const handleLogin = () =>
    loginWithRedirect({
      appState: { returnTo: `${window.location.pathname}${window.location.search}` },
      authorizationParams: { ui_locales: getAuth0UiLocale(language) },
    });

  return (
    <button
      type="button"
      onClick={handleLogin}
      className={cn(
        "relative z-20 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-semibold text-mint-deep underline-offset-2 hover:underline text-left focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
        className
      )}
    >
      <LogIn className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
      {language === "zh" ? "登录后查看创作者的联系方式" : "Sign in to see the creator's contact"}
    </button>
  );
}
