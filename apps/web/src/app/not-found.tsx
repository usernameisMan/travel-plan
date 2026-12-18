"use client";

import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { MapPinOff } from "lucide-react";
import { Paper, Washi, journalButtonClass } from "@/components/journal";
import { ShellStamp } from "@/components/ShellStamp";
import { useLanguageStore } from "@/store/languageStore";

export default function NotFound() {
  const { isAuthenticated } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  return (
    <div className="w-full h-full min-h-[60vh] flex items-center justify-center p-6">
      <Paper className="w-full max-w-sm text-center px-7 pt-8 pb-7">
        <Washi pattern="grid" className="-top-3 left-1/2 w-24 -translate-x-1/2 -rotate-3" />
        <ShellStamp icon={MapPinOff} tone="butter" className="mx-auto mb-4" />
        <h1 className="font-display font-normal text-2xl tracking-[0.03em] text-ink">
          {isZh ? "找不到这个页面" : "Page not found"}
        </h1>
        <p className="text-sm text-ink-soft mt-2 leading-relaxed">
          {isZh ? "链接可能已失效，或者地址输错了。" : "The link may have expired, or the address has a typo."}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Link href={isAuthenticated ? "/packets" : "/"} className={journalButtonClass("primary")}>
            {isAuthenticated ? (isZh ? "回到我的路线" : "Back to my routes") : isZh ? "回到首页" : "Back to home"}
          </Link>
          <Link href="/travelPlans" className={journalButtonClass("paper")}>
            {isZh ? "看看精选路线" : "Explore routes"}
          </Link>
        </div>
      </Paper>
    </div>
  );
}
