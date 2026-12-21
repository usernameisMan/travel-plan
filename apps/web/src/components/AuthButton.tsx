"use client";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { clearOfflineCopies } from "@/lib/offlineTrips";

import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Coins, Gift, KeyRound, LogOut, Map, MessageSquare, Plus, User } from "lucide-react";
import { openFeedback } from "@/lib/feedback";
import { openInvite, useMyReferrals } from "@/lib/referral";
import { LoginLink } from "@/components/LoginLink";

export default function AuthButton() {
  const setToken = useAuthStore((state) => state.setToken);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const { isAuthenticated, logout, isLoading, user, getAccessTokenSilently } =
    useAuth0();
  const [imageError, setImageError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const token = useAuthStore((state) => state.token);
  // Read when the menu opens, so the invited count is fresh; hidden while the backend lacks the API
  const referrals = useMyReferrals(menuOpen && isAuthenticated && Boolean(token));

  useEffect(() => {
    if (!isAuthenticated) return;
    const fetchToken = async () => {
      try {
        const token = await getAccessTokenSilently();
        setToken(token as string);
      } catch (error) {
        console.error("Failed to get access token:", error);
      }
    };
    fetchToken();
  }, [getAccessTokenSilently, setToken, isAuthenticated]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Same footprint as the login pill, so the bar does not shift when Auth0 answers
  if (isLoading)
    return (
      <div role="status" className="h-10 w-[84px] rounded-full border-[1.5px] border-dashed border-ink/30">
        <span className="sr-only">{t.loading}</span>
      </div>
    );

  const itemClass =
    "flex items-center gap-2.5 min-h-11 px-3.5 text-sm text-ink-soft no-underline hover:bg-butter/20 hover:text-ink transition-colors";

  if (isAuthenticated) {
    return (
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={language === "zh" ? "账户菜单" : "Account menu"}
          className="j-pill !min-h-10 !gap-2 !px-1.5 sm:!pl-1.5 sm:!pr-3"
        >
          {user?.picture && !imageError ? (
            <Image
              src={user.picture}
              alt={user?.name || "User"}
              width={28}
              height={28}
              className="rounded-full"
              onError={() => setImageError(true)}
              unoptimized
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-peach flex items-center justify-center font-round font-semibold text-sm text-ink" aria-hidden="true">
              {user?.name?.charAt(0).toUpperCase() || "U"}
            </span>
          )}
          <span className="hidden sm:inline text-sm font-medium text-ink max-w-[110px] truncate">
            {user?.name || "User"}
          </span>
          <ChevronDown
            className={`hidden sm:block w-4 h-4 text-ink-muted transition-transform duration-200 motion-reduce:transition-none ${
              menuOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        {menuOpen && (
          <div className="j-paper absolute right-0 mt-2 w-56 !rounded-card !shadow-lift border-[1.5px] border-ink py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none">
            <div className="px-3.5 pt-1.5 pb-2.5 mb-1 border-b-[1.5px] border-dashed border-ink/20">
              <p className="text-sm font-bold text-ink truncate">{user?.name || "User"}</p>
              {user?.email && <p className="text-xs text-ink-muted truncate">{user.email}</p>}
            </div>
            <Link href="/profile" onClick={() => setMenuOpen(false)} className={itemClass}>
              <User className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {language === "zh" ? "个人中心 & 订单" : "Profile & Orders"}
            </Link>
            <Link href="/packets" onClick={() => setMenuOpen(false)} className={itemClass}>
              <Map className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {t.myTravelPlans}
            </Link>
            <Link href="/credits" onClick={() => setMenuOpen(false)} className={itemClass}>
              <Coins className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {language === "zh" ? "购买积分" : "Buy credits"}
            </Link>
            <Link href="/creator" onClick={() => setMenuOpen(false)} className={itemClass}>
              <KeyRound className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {language === "zh" ? "分享码管理" : "Access codes"}
            </Link>
            <Link href="/createTravelPlan" onClick={() => setMenuOpen(false)} className={itemClass}>
              <Plus className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {t.createNewPlan}
            </Link>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openFeedback();
              }}
              className={`w-full text-left ${itemClass}`}
            >
              <MessageSquare className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {t.feedbackEntry}
            </button>
            {!referrals.unavailable && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openInvite();
                }}
                className={`w-full text-left ${itemClass}`}
              >
                <Gift className="w-4 h-4 text-ink-muted" aria-hidden="true" />
                <span className="flex-1">{t.inviteEntry}</span>
                {referrals.data && (
                  <span className="font-round text-xs font-semibold tabular-nums text-ink-muted">
                    {t.inviteMenuCount.replace("{count}", String(referrals.data.invitedCount))}
                  </span>
                )}
              </button>
            )}
            <div className="my-1 border-t-[1.5px] border-dashed border-ink/20" />
            <button
              className="w-full flex items-center gap-2.5 min-h-11 px-3.5 text-sm text-peach-deep hover:bg-peach/10 transition-colors"
              onClick={() => {
                setMenuOpen(false);
                clearAuth();
                clearOfflineCopies();
                logout({
                  logoutParams: { returnTo: window.location.origin },
                });
              }}
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              {t.logout}
            </button>
          </div>
        )}
      </div>
    );
  }
  return <LoginLink className="j-pill">{t.login}</LoginLink>;
}
