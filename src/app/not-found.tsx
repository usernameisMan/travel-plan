"use client";

import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguageStore } from "@/store/languageStore";

export default function NotFound() {
  const { isAuthenticated } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  return (
    <div className="w-full h-full min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-sm text-center">
        <MapPinOff className="w-10 h-10 mx-auto mb-4 text-brand-600" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-gray-900">{isZh ? "找不到这个页面" : "Page not found"}</h1>
        <p className="text-sm text-gray-600 mt-2 leading-relaxed">
          {isZh ? "链接可能已失效，或者地址输错了。" : "The link may have expired, or the address has a typo."}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button
            asChild
            className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
          >
            <Link href={isAuthenticated ? "/packets" : "/"}>
              {isAuthenticated ? (isZh ? "回到我的旅行计划" : "Back to my plans") : isZh ? "回到首页" : "Back to home"}
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 rounded-xl">
            <Link href="/travelPlans">{isZh ? "看看精选路线" : "Explore routes"}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
