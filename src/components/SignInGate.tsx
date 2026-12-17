"use client";

import { Lock } from "lucide-react";
import { LoginLink } from "@/components/LoginLink";
import { useLanguageStore } from "@/store/languageStore";

/** The one sign-in wall for pages that need an account: same card, icon and button everywhere. */
export function SignInGate({ title, text }: { title: string; text: string }) {
  const isZh = useLanguageStore((state) => state.language) === "zh";

  return (
    <div className="w-full h-full min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md text-center p-8 bg-white rounded-3xl border border-brand-100 shadow-sm">
        <Lock className="w-10 h-10 text-brand-600 mx-auto mb-5" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-gray-900 mb-2 text-balance">{title}</h1>
        <p className="text-gray-600 mb-6">{text}</p>
        {/* LoginLink returns to this page, query included */}
        <LoginLink className="inline-flex items-center justify-center w-full sm:w-auto bg-brand-600 hover:bg-brand-700 text-white px-8 h-11 rounded-xl font-semibold transition-colors">
          {isZh ? "去登录" : "Sign in"}
        </LoginLink>
      </div>
    </div>
  );
}
