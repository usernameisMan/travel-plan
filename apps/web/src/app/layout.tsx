"use client";
import { Fredoka, Noto_Sans_SC, Onest, ZCOOL_KuaiLe } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { usePathname } from "next/navigation";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import Link from "next/link";
import { cn } from "@/lib/utils";
import AuthProvider from "./AuthProvider";
import AuthButton from "@/components/AuthButton";
import { Wordmark } from "@/components/Wordmark";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LanguageInitializer } from "@/components/language-initializer";
import { LanguageDetectionStatus } from "@/components/language-detection-status";
import { Toaster } from "@/components/ui/toaster";
import { InstallPwaPrompt } from "@/components/InstallPwaPrompt";
import { OfflineSupport } from "@/components/OfflineSupport";
import { AppLoading } from "@/components/AppLoading";
import { PageTitle } from "@/components/PageTitle";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { APP_LOADING_SCRIPT, APP_LOADING_STYLE } from "@/lib/appLoading";
import { LEAVE_GUARD_SCRIPT } from "@/lib/leaveGuard";
import { VIEWPORT_LOCK_SCRIPT } from "@/lib/viewportLock";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";

// Latin face. Its size and width sit level with PingFang / Noto Sans SC, so mixed lines read as one voice
const onest = Onest({
  subsets: ["latin", "latin-ext"],
  variable: "--font-latin",
  display: "swap",
});

// Chinese face for devices without PingFang (Windows, Android, Linux). Google serves it in ~100
// unicode-range slices; next/font self-hosts every slice and a page only downloads the ones its
// characters touch. Apple devices list PingFang first in the stack, so they never fetch it.
const notoSansSC = Noto_Sans_SC({
  preload: false,
  variable: "--font-cjk",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
});

// Homepage faces (DESIGN.md, Typography). None is preloaded: a page downloads them only when its
// text uses them, so the other pages never fetch these files.
// Display: ZCOOL KuaiLe, a rounded hand-cut Chinese face, served in unicode-range slices like Noto Sans SC
const zcoolKuaiLe = ZCOOL_KuaiLe({
  weight: "400",
  preload: false,
  variable: "--font-zcool",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
});

// Numerals, codes and the wordmark
const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600"],
  preload: false,
  variable: "--font-fredoka",
  display: "swap",
});

// Hand-written notes: LXGW WenKai GB Screen (SIL OFL 1.1), cut down to the characters the homepage
// uses (see fonts/README.md for how to cut it again after changing that copy)
const wenkai = localFont({
  src: "./fonts/lxgw-wenkai-gb-screen-home.woff2",
  weight: "400",
  preload: false,
  variable: "--font-wenkai",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
});

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2";

const desktopLinkClass = (active?: boolean) =>
  cn(
    navigationMenuTriggerStyle(),
    "rounded-xl bg-transparent",
    focusRing,
    active ? "bg-brand-50 text-brand-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
  );

const mobileLinkClass = (active?: boolean) =>
  cn(
    "block px-3 py-3 rounded-xl text-base font-medium transition-colors",
    focusRing,
    active ? "text-brand-700 bg-brand-50" : "text-gray-700 hover:text-gray-900 hover:bg-gray-100"
  );

/** The logo; signed-in visitors treat My routes as their home */
function LogoLink({ isAuthenticated, compact = false }: { isAuthenticated: boolean; compact?: boolean }) {
  return (
    <Link href={isAuthenticated ? "/packets" : "/"} className={cn("inline-flex items-center min-h-11 rounded-md", focusRing)}>
      <Wordmark className={compact ? "text-lg md:text-xl" : "text-lg md:text-2xl"} />
    </Link>
  );
}

function NavigationBar() {
  const passName = usePathname();
  const isCreatorPage = passName === "/creator" || Boolean(passName?.startsWith("/creator/"));
  // Includes a route's own page under /packets/[id]/view
  const isPacketsPage = passName === "/packets" || Boolean(passName?.startsWith("/packets/"));
  // The editor is a focused workspace: only the logo (a way home) and the account menu stay
  const isEditor = passName === "/createTravelPlan" || Boolean(passName?.startsWith("/createTravelPlan/"));
  const { isAuthenticated } = useAuth0();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  // Close the phone menu on route change and on Escape
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [passName]);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobileMenuOpen]);

  // The sign-in hand-off has its own way back (fallback and error buttons); a full bar only distracts
  if (passName === "/login" || passName?.startsWith("/login/")) return null;

  // The homepage draws its own bar on the cutting mat (components/home/HomeHeader)
  if (passName === "/") return null;

  if (isEditor) {
    return (
      <section data-nav-hide className="w-full sticky top-0 z-30 bg-white border-b border-brand-100">
        <div className="flex items-center justify-between h-11 md:h-12 px-3 sm:px-4">
          <LogoLink isAuthenticated={isAuthenticated} compact />
          <AuthButton />
        </div>
      </section>
    );
  }

  return (
    <section
      data-nav-hide
      className={cn(
        "w-full sticky top-0 z-30 bg-white border-b border-brand-100"
      )}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between h-16 px-4 sm:px-6 lg:px-8">
        <LogoLink isAuthenticated={isAuthenticated} />
        
        {/* Desktop Navigation */}
        <div className="hidden md:flex items-center gap-6">
          <NavigationMenu>
            <NavigationMenuList>
              <NavigationMenuItem>
                <Link href={isAuthenticated ? "/?home=1" : "/"} legacyBehavior passHref>
                  <NavigationMenuLink
                    className={desktopLinkClass(passName === "/")}
                    aria-current={passName === "/" ? "page" : undefined}
                  >
                    {t.home}
                  </NavigationMenuLink>
                </Link>
              </NavigationMenuItem>
              <NavigationMenuItem>
                <Link href="/travelPlans" legacyBehavior passHref>
                  <NavigationMenuLink
                    className={desktopLinkClass(passName?.startsWith("/travelPlans"))}
                    aria-current={passName?.startsWith("/travelPlans") ? "page" : undefined}
                  >
                    {language === "zh" ? "精选路线" : "Routes"}
                  </NavigationMenuLink>
                </Link>
              </NavigationMenuItem>
              <NavigationMenuItem>
                <Link href="/credits" legacyBehavior passHref>
                  <NavigationMenuLink
                    className={desktopLinkClass(passName?.startsWith("/credits"))}
                    aria-current={passName?.startsWith("/credits") ? "page" : undefined}
                  >
                    {language === "zh" ? "购买积分" : "Credits"}
                  </NavigationMenuLink>
                </Link>
              </NavigationMenuItem>
              {isAuthenticated && (
                <NavigationMenuItem>
                  <Link href="/creator" legacyBehavior passHref>
                    <NavigationMenuLink
                      className={desktopLinkClass(isCreatorPage)}
                      aria-current={isCreatorPage ? "page" : undefined}
                    >
                      {language === "zh" ? "分享码管理" : "Access codes"}
                    </NavigationMenuLink>
                  </Link>
                </NavigationMenuItem>
              )}
              {isAuthenticated && (
                <NavigationMenuItem>
                  <Link href="/packets" legacyBehavior passHref>
                    <NavigationMenuLink
                      className={desktopLinkClass(isPacketsPage)}
                      aria-current={isPacketsPage ? "page" : undefined}
                    >
                      {t.myTravelPlans}
                    </NavigationMenuLink>
                  </Link>
                </NavigationMenuItem>
              )}
            </NavigationMenuList>
          </NavigationMenu>
          <LanguageSwitcher />
          <AuthButton />
        </div>

        {/* Mobile Menu Button */}
        <div className="md:hidden flex items-center gap-1">
          <LanguageSwitcher />
          <AuthButton />
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className={cn("p-2.5 -mr-2 rounded-xl text-gray-700 hover:bg-gray-100 transition-colors", focusRing)}
            aria-label={language === "zh" ? "打开或关闭菜单" : "Toggle menu"}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-menu"
          >
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              {isMobileMenuOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Menu: overlays the page below the bar instead of pushing it down */}
      {isMobileMenuOpen && (
        <>
        {/* Backdrop, positioned from the bottom edge of this sticky bar */}
        <div
          aria-hidden="true"
          className="md:hidden absolute top-full left-0 right-0 h-[100dvh] bg-black/20 animate-in fade-in duration-200"
          onClick={() => setIsMobileMenuOpen(false)}
        />
        <div id="mobile-menu" className="md:hidden absolute top-full left-0 right-0 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-b border-brand-100 bg-white shadow-lg animate-in slide-in-from-top-2 duration-200">
          <div className="px-4 py-3 space-y-1">
            <Link
              href={isAuthenticated ? "/?home=1" : "/"}
              className={mobileLinkClass(passName === "/")}
              aria-current={passName === "/" ? "page" : undefined}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {t.home}
            </Link>
            <Link
              href="/travelPlans"
              className={mobileLinkClass(passName?.startsWith("/travelPlans"))}
              aria-current={passName?.startsWith("/travelPlans") ? "page" : undefined}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {language === "zh" ? "精选路线" : "Routes"}
            </Link>
            <Link
              href="/credits"
              className={mobileLinkClass(passName?.startsWith("/credits"))}
              aria-current={passName?.startsWith("/credits") ? "page" : undefined}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {language === "zh" ? "购买积分" : "Buy credits"}
            </Link>
            {isAuthenticated && (
              <Link
                href="/creator"
                className={mobileLinkClass(isCreatorPage)}
                aria-current={isCreatorPage ? "page" : undefined}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {language === "zh" ? "分享码管理" : "Access codes"}
              </Link>
            )}
            {isAuthenticated && (
              <Link
                href="/packets"
                className={mobileLinkClass(isPacketsPage)}
                aria-current={isPacketsPage ? "page" : undefined}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {t.myTravelPlans}
              </Link>
            )}
          </div>
        </div>
        </>
      )}
    </section>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning className={cn("w-full", onest.variable, notoSansSC.variable, zcoolKuaiLe.variable, fredoka.variable, wenkai.variable)}>
      <head>
        {/* Must run before the app router starts listening; see lib/leaveGuard */}
        <script dangerouslySetInnerHTML={{ __html: LEAVE_GUARD_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: APP_LOADING_STYLE }} />
        <script dangerouslySetInnerHTML={{ __html: APP_LOADING_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: VIEWPORT_LOCK_SCRIPT }} />
        <title>PlanPinGo — AI 旅行地图攻略</title>
        <meta name="description" content="AI 智能旅行规划、精细地图攻略创作与实景导航" />
        <meta property="og:site_name" content="PlanPinGo" />
        <link rel="dns-prefetch" href="https://api.mapbox.com" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0465a0" />
        {/* Only a light theme exists (see color-scheme in globals.css); Dark Reader would recolor the
            controls but not the map tiles, leaving a half-dark page */}
        <meta name="darkreader-lock" />
        {/* Light only: no dark theme exists, so browsers must not invert the page (forced dark modes) */}
        <meta name="color-scheme" content="only light" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="PlanPinGo" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </head>
      <body className="flex flex-col w-full min-h-dvh font-sans relative">
        <ErrorBoundary>
          <AuthProvider>
            <AppLoading />
            <LanguageInitializer />
            <PageTitle />
            <NavigationBar />
            <OfflineSupport />
            <InstallPwaPrompt />
            <main className="w-full flex-1 relative z-10 overflow-y-auto">{children}</main>
            <Toaster />
            <LanguageDetectionStatus />
          </AuthProvider>
        </ErrorBoundary>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
