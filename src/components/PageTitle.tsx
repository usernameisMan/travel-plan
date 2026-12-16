"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";

const TITLES: Record<string, { zh: string; en: string }> = {
  "/": { zh: "AI 旅行地图攻略", en: "AI travel maps" },
  "/login": { zh: "登录", en: "Sign in" },
  "/packets": { zh: "我的旅行计划", en: "My plans" },
  "/createTravelPlan": { zh: "编辑行程", en: "Edit trip" },
  "/travelPlans": { zh: "精选路线", en: "Routes" },
  "/redeem": { zh: "兑换码解锁", en: "Redeem a code" },
  "/credits": { zh: "购买积分", en: "Buy credits" },
  "/creator": { zh: "解锁码管理", en: "Access codes" },
  "/profile": { zh: "个人中心", en: "Profile" },
};

/** Names the browser tab. Trip pages are not listed: useDocumentTitle names those after the trip. */
export function PageTitle() {
  const pathname = usePathname();
  const { language } = useLanguageStore();

  useEffect(() => {
    const title = TITLES[pathname || ""]?.[language];
    if (!title) return;
    document.title = pathname === "/" ? `PlanPinGo — ${title}` : `${title} · PlanPinGo`;
  }, [pathname, language]);

  return null;
}
