"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import AuthButton from "@/components/AuthButton";
import { LoginLink } from "@/components/LoginLink";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";
import { PinMark } from "./InkDefs";
import s from "./home.module.css";

function Globe() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M2.5 10h15M10 2.5c2.2 2.3 2.2 12.7 0 15M10 2.5c-2.2 2.3-2.2 12.7 0 15" />
    </svg>
  );
}

/**
 * The homepage's own bar, sitting on the cutting mat. Same destinations as the site bar in
 * app/layout.tsx (which steps aside on this page); on narrow screens they fold into a paper sheet.
 */
export function HomeHeader() {
  const { isAuthenticated, isLoading } = useAuth0();
  const { language, setLanguage } = useLanguageStore();
  const isZh = language === "zh";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Focus moves into the sheet when it opens and back to its button when it closes
  useEffect(() => {
    if (menuOpen) closeRef.current?.focus();
    else if (wasOpen.current) menuBtnRef.current?.focus();
    wasOpen.current = menuOpen;
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const links = [
    { href: isAuthenticated ? "/?home=1" : "/", label: isZh ? "首页" : "Home", current: true },
    { href: "/travelPlans", label: isZh ? "精选路线" : "Routes" },
    { href: "/credits", label: isZh ? "购买积分" : "Credits" },
    ...(isAuthenticated
      ? [
          { href: "/creator", label: isZh ? "分享码管理" : "Access codes" },
          { href: "/packets", label: isZh ? "我的路线" : "My routes" },
        ]
      : []),
  ];

  const langButton = (
    <button
      type="button"
      className={s.lang}
      onClick={() => setLanguage(isZh ? "en" : "zh")}
      aria-label={isZh ? "Switch to English" : "切换到中文"}
    >
      <Globe />
      {isZh ? "中文" : "English"}
    </button>
  );

  // Signed-in visitors keep the account menu; signed-out ones get the paper login pill
  const account = isLoading ? null : isAuthenticated ? (
    <AuthButton />
  ) : (
    <LoginLink className={s.login}>{isZh ? "登录" : "Log in"}</LoginLink>
  );

  return (
    <>
      <header className={s.nav}>
        <Link className={s.wordmark} href={isAuthenticated ? "/packets" : "/"} aria-label={isZh ? "PlanPinGo 首页" : "PlanPinGo home"}>
          <PinMark />
          <b>PlanPinGo</b>
        </Link>
        <nav aria-label={isZh ? "主导航" : "Main"}>
          <ul className={s.navLinks}>
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} aria-current={link.current ? "page" : undefined}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className={s.navRight}>
          {langButton}
          {account}
        </div>
        <button
          ref={menuBtnRef}
          className={s.menuBtn}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="home-menu"
          aria-label={isZh ? "打开菜单" : "Open menu"}
          onClick={() => setMenuOpen(true)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M5 7h14M5 12h14M5 17h9" />
          </svg>
        </button>
      </header>

      {menuOpen && (
        <>
          <div className={s.scrim} onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <div
            id="home-menu"
            className={cn(s.paper, s.msheet)}
            role="dialog"
            aria-modal="true"
            aria-label={isZh ? "菜单" : "Menu"}
          >
            <span className={cn(s.washi, s.stripe, s.ws)} aria-hidden="true" />
            <div className={s.mtop}>
              <b>{isZh ? "菜单" : "Menu"}</b>
              <button ref={closeRef} className={s.mclose} type="button" aria-label={isZh ? "关闭菜单" : "Close menu"} onClick={() => setMenuOpen(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <nav className={s.mnav} aria-label={isZh ? "菜单导航" : "Menu"}>
              {links.map((link) => (
                <Link key={link.href} href={link.href} aria-current={link.current ? "page" : undefined} onClick={() => setMenuOpen(false)}>
                  {link.label}
                </Link>
              ))}
            </nav>
            <div className={s.mrow}>
              {langButton}
              {account}
            </div>
          </div>
        </>
      )}
    </>
  );
}
