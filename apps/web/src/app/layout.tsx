"use client";
import { Fredoka, Noto_Sans_SC, Onest, ZCOOL_KuaiLe } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import AuthProvider from "./AuthProvider";
import AuthButton from "@/components/AuthButton";
import { Wordmark } from "@/components/Wordmark";
import { Washi } from "@/components/journal";
import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useRef, useState } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LanguageInitializer } from "@/components/language-initializer";
import { LanguageDetectionStatus } from "@/components/language-detection-status";
import { Toaster } from "@/components/ui/toaster";
import { InstallPwaPrompt } from "@/components/InstallPwaPrompt";
import { OfflineSupport } from "@/components/OfflineSupport";
import { AppLoading } from "@/components/AppLoading";
import { PageTitle } from "@/components/PageTitle";
import { FeedbackDialogHost } from "@/components/FeedbackDialog";
import { InviteHost } from "@/components/InviteFriends";
import { AnnouncementHost } from "@/components/AnnouncementDialog";
import { openFeedback } from "@/lib/feedback";
import { MessageSquare } from "lucide-react";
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

/** The logo; signed-in visitors treat My routes as their home */
function LogoLink({ isAuthenticated, compact = false, label }: { isAuthenticated: boolean; compact?: boolean; label: string }) {
  return (
    <Link
      href={isAuthenticated ? "/packets" : "/"}
      aria-label={label}
      className="inline-flex items-center min-h-11 rounded-control no-underline"
    >
      <Wordmark compact={compact} />
    </Link>
  );
}

/**
 * The site bar on the cutting mat, drawn like the homepage's HomeHeader (which replaces it on "/"):
 * wordmark, ink links with a peach underline on the current page, the paper login pill. Below 1024px
 * the links fold into a paper sheet that drops from the top.
 */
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
  const isZh = language === "zh";
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Close the phone menu on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [passName]);

  // Focus moves into the sheet when it opens and back to its button when it closes; Escape closes it
  useEffect(() => {
    if (isMobileMenuOpen) closeRef.current?.focus();
    else if (wasOpen.current) menuBtnRef.current?.focus();
    wasOpen.current = isMobileMenuOpen;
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

  const logoLabel = isZh ? "PlanPinGo 首页" : "PlanPinGo home";

  if (isEditor) {
    return (
      <header data-nav-hide className="w-full sticky top-0 z-30 safe-top border-b border-ink/10">
        <div className="flex items-center justify-between h-12 px-3 sm:px-4">
          <LogoLink isAuthenticated={isAuthenticated} compact label={logoLabel} />
          <AuthButton />
        </div>
      </header>
    );
  }

  const links = [
    { href: isAuthenticated ? "/?home=1" : "/", label: t.home, current: false },
    { href: "/travelPlans", label: isZh ? "精选路线" : "Routes", current: Boolean(passName?.startsWith("/travelPlans")) },
    { href: "/credits", label: isZh ? "购买积分" : "Credits", current: Boolean(passName?.startsWith("/credits")) },
    ...(isAuthenticated
      ? [
          { href: "/creator", label: isZh ? "分享码管理" : "Access codes", current: isCreatorPage },
          { href: "/packets", label: t.myTravelPlans, current: isPacketsPage },
        ]
      : []),
  ];

  return (
    <header data-nav-hide className="w-full sticky top-0 z-30 safe-top">
      <div className="mx-auto flex h-16 lg:h-[72px] w-[1360px] max-w-[calc(100%-28px)] lg:max-w-[calc(100%-48px)] items-center gap-3 lg:gap-12">
        <LogoLink isAuthenticated={isAuthenticated} label={logoLabel} />

        {/* Desktop */}
        <nav aria-label={isZh ? "主导航" : "Main"} className="hidden lg:block">
          <ul className="flex gap-[30px] list-none m-0 p-0">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="j-navlink" aria-current={link.current ? "page" : undefined}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden lg:flex ml-auto items-center gap-[22px]">
          <button
            type="button"
            onClick={openFeedback}
            className="j-navlink inline-flex items-center gap-1.5 bg-transparent border-0 cursor-pointer"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {t.feedbackEntry}
          </button>
          <LanguageSwitcher />
          <AuthButton />
        </div>

        {/* Phone and tablet: the account stays on the bar, everything else goes in the sheet */}
        <div className="lg:hidden ml-auto flex items-center gap-2">
          <AuthButton />
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-control border-[1.5px] border-ink bg-paper text-ink"
            aria-label={isZh ? "打开菜单" : "Open menu"}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-menu"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[22px] w-[22px]" aria-hidden="true">
              <path d="M5 7h14M5 12h14M5 17h9" />
            </svg>
          </button>
        </div>
      </div>

      {/* Phone menu: a sheet of paper dropping over the page, taped at the top */}
      {isMobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            className="lg:hidden fixed inset-0 z-[60] bg-[rgba(40,60,50,0.28)] animate-in fade-in duration-200 motion-reduce:animate-none"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label={isZh ? "菜单" : "Menu"}
            className="j-paper lg:hidden !fixed left-3 right-3 top-[calc(10px+env(safe-area-inset-top))] z-[61] !rounded-field animate-in fade-in slide-in-from-top-3 duration-300 ease-out-expo motion-reduce:animate-none"
          >
            <Washi pattern="stripe" className="-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
            {/* Scrolls inside, so a short landscape screen still reaches every link while the tape stays on top */}
            <div className="max-h-[calc(100dvh-20px-env(safe-area-inset-top))] overflow-y-auto px-5 pt-[18px] pb-[calc(20px+env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <b className="font-display font-normal text-[22px]">{isZh ? "菜单" : "Menu"}</b>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-control border-[1.5px] border-ink bg-paper text-ink"
                aria-label={isZh ? "关闭菜单" : "Close menu"}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[22px] w-[22px]" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <nav aria-label={isZh ? "菜单导航" : "Menu"} className="mt-2 flex flex-col">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={link.current ? "page" : undefined}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center min-h-[52px] text-[17px] no-underline border-b-[1.5px] border-dashed border-ink/20",
                    link.current ? "text-ink font-bold" : "text-ink-soft"
                  )}
                >
                  {link.current && <span className="mr-2.5 h-2 w-2 rounded-full bg-peach" aria-hidden="true" />}
                  {link.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  openFeedback();
                }}
                className="flex items-center gap-2.5 min-h-[52px] text-[17px] text-ink-soft text-left border-b-[1.5px] border-dashed border-ink/20"
              >
                <MessageSquare className="h-[18px] w-[18px]" aria-hidden="true" />
                {t.feedbackEntry}
              </button>
            </nav>
            <div className="mt-4 flex items-center justify-between">
              <LanguageSwitcher className="text-base" />
            </div>
            </div>
          </div>
        </>
      )}
    </header>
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
        <meta name="description" content="把旅行攻略做成能跟着走的地图路线，给别人带路" />
        <meta property="og:site_name" content="PlanPinGo" />
        <link rel="dns-prefetch" href="https://api.mapbox.com" />
        <link rel="manifest" href="/manifest.json" />
        {/* The cutting mat, so the browser bar continues the page */}
        <meta name="theme-color" content="#dcefe5" />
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
            <FeedbackDialogHost />
            <InviteHost />
            <AnnouncementHost />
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
