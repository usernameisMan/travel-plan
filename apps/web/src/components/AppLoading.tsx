"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { expectsSignIn, finishAppLoading, isHomeRequested } from "@/lib/appLoading";
import { useLanguageStore } from "@/store/languageStore";
import { PinMark } from "@/components/journal";

// Layout effects do nothing on the server and React warns about them there
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The loading sign of the first visit; see lib/appLoading. */
export function AppLoading() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useAuth0();
  const initialized = useLanguageStore((state) => state.initialized);

  useBrowserLayoutEffect(() => {
    if (!initialized) return;
    // Signed-in visitors are about to leave the home page, so do not show it on the way
    const leavingHome =
      pathname === "/" && !isHomeRequested() && (isLoading ? expectsSignIn() : isAuthenticated);
    if (!leavingHome) finishAppLoading();
  }, [initialized, pathname, isLoading, isAuthenticated]);

  return (
    <div className="app-loading" role="status">
      <PinMark className="app-loading-mark" />
      <span lang="zh-CN">加载中…</span>
      <span lang="en">Loading…</span>
    </div>
  );
}
