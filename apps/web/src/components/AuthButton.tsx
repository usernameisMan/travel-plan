"use client";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { clearOfflineCopies } from "@/lib/offlineTrips";

import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Coins, KeyRound, LogOut, Map, Plus, User } from "lucide-react";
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
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (isLoading)
    return (
      <div className="px-3 md:px-4 py-2 rounded-xl bg-brand-50 text-brand-700 font-semibold text-sm flex items-center gap-2">
        <div className="w-3.5 h-3.5 rounded-full border-2 border-brand-200 border-t-brand-600 animate-spin" />
        {t.loading}
      </div>
    );

  if (isAuthenticated) {
    return (
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={language === "zh" ? "账户菜单" : "Account menu"}
          className="flex items-center gap-2 h-10 px-2 sm:px-3 bg-white hover:bg-gray-50 border border-gray-200 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {user?.picture && !imageError ? (
            <Image
              src={user.picture}
              alt={user?.name || "User"}
              width={26}
              height={26}
              className="rounded-full"
              onError={() => setImageError(true)}
              unoptimized
            />
          ) : (
            <div className="w-6 h-6 rounded-full bg-brand-600 flex items-center justify-center">
              <span className="text-white text-xs font-semibold">
                {user?.name?.charAt(0).toUpperCase() || "U"}
              </span>
            </div>
          )}
          <span className="hidden sm:inline text-sm font-medium text-gray-700 max-w-[110px] truncate">
            {user?.name || "User"}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${
              menuOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {menuOpen && (
          <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-gray-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3.5 py-2 border-b border-gray-100">
              <p className="text-sm font-semibold text-gray-800 truncate">
                {user?.name || "User"}
              </p>
              {user?.email && (
                <p className="text-xs text-gray-500 truncate">{user.email}</p>
              )}
            </div>
            <Link
              href="/profile"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              <User className="w-4 h-4 text-gray-500" />
              {language === "zh" ? "个人中心 & 订单" : "Profile & Orders"}
            </Link>
            <Link
              href="/packets"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              <Map className="w-4 h-4 text-gray-500" />
              {t.myTravelPlans}
            </Link>
            <Link
              href="/credits"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              <Coins className="w-4 h-4 text-gray-500" />
              {language === "zh" ? "购买积分" : "Buy credits"}
            </Link>
            <Link
              href="/creator"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              <KeyRound className="w-4 h-4 text-gray-500" />
              {language === "zh" ? "分享码管理" : "Access codes"}
            </Link>
            <Link
              href="/createTravelPlan"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              <Plus className="w-4 h-4 text-gray-500" />
              {t.createNewPlan}
            </Link>
            <div className="my-1 border-t border-gray-100" />
            <button
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
              onClick={() => {
                setMenuOpen(false);
                clearAuth();
                clearOfflineCopies();
                logout({
                  logoutParams: { returnTo: window.location.origin },
                });
              }}
            >
              <LogOut className="w-4 h-4" />
              {t.logout}
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <LoginLink
      className="inline-flex items-center h-10 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      {t.login}
    </LoginLink>
  );
}
