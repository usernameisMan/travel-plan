"use client";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";

import { useAuth0 } from "@auth0/auth0-react";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, Map, Plus, Sparkles, User } from "lucide-react";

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
      <div className="px-3 md:px-4 py-2 rounded-xl bg-gradient-to-r from-purple-400 to-pink-400 text-white font-semibold shadow opacity-80 text-sm flex items-center gap-2">
        <div className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
        {t.loading}
      </div>
    );

  if (isAuthenticated) {
    return (
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex items-center gap-2 px-3 py-1.5 bg-white/80 hover:bg-purple-50/80 border border-purple-200/80 rounded-xl shadow-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-purple-300"
        >
          {user?.picture && !imageError ? (
            <Image
              src={user.picture}
              alt={user?.name || "User"}
              width={26}
              height={26}
              className="rounded-full ring-2 ring-purple-200"
              onError={() => setImageError(true)}
              unoptimized
            />
          ) : (
            <div className="w-6 h-6 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center">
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
          <div className="absolute right-0 mt-2 w-52 bg-white/95 backdrop-blur-md rounded-xl shadow-xl border border-purple-100 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3.5 py-2 border-b border-gray-100">
              <p className="text-sm font-semibold text-gray-800 truncate">
                {user?.name || "User"}
              </p>
              {user?.email && (
                <p className="text-xs text-gray-400 truncate">{user.email}</p>
              )}
            </div>
            <Link
              href="/profile"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
            >
              <User className="w-4 h-4 text-indigo-500" />
              {language === "zh" ? "个人中心 & 订单" : "Profile & Orders"}
            </Link>
            <Link
              href="/packets"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
            >
              <Map className="w-4 h-4 text-purple-500" />
              {t.myTravelPlans}
            </Link>
            <Link
              href="/creator"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              {language === "zh" ? "创作者中心" : "Creator Studio"}
            </Link>
            <Link
              href="/createTravelPlan"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-gray-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
            >
              <Plus className="w-4 h-4 text-pink-500" />
              {t.createNewPlan}
            </Link>
            <div className="my-1 border-t border-gray-100" />
            <button
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
              onClick={() => {
                setMenuOpen(false);
                clearAuth();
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
    <Link href="/login">
      <button className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold shadow hover:shadow-lg hover:from-purple-600 hover:to-pink-600 transition-all duration-300 active:scale-95 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400">
        {t.login}
      </button>
    </Link>
  );
}
