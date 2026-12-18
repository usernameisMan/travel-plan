"use client";

import React from "react";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

interface LanguageSwitcherProps {
  className?: string;
}

function Globe() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-[17px] w-[17px]">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M2.5 10h15M10 2.5c2.2 2.3 2.2 12.7 0 15M10 2.5c-2.2 2.3-2.2 12.7 0 15" />
    </svg>
  );
}

/**
 * Switches between the two languages: a globe and the current language in soft ink, the same as the
 * homepage bar. There are only two, so one press flips to the other.
 */
export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ className }) => {
  const { language, setLanguage } = useLanguageStore();
  const isZh = language === "zh";

  return (
    <button
      type="button"
      onClick={() => setLanguage(isZh ? "en" : "zh")}
      aria-label={isZh ? "Switch to English" : "切换到中文"}
      className={cn(
        "inline-flex items-center gap-1.5 min-h-11 px-0.5 bg-transparent border-0 text-[15px] text-ink-soft hover:text-ink transition-colors cursor-pointer",
        className
      )}
    >
      <Globe />
      {isZh ? "中文" : "English"}
    </button>
  );
};
