"use client";

import { Lock } from "lucide-react";
import { LoginLink } from "@/components/LoginLink";
import { Paper, Washi, journalButtonClass } from "@/components/journal";
import { ShellStamp } from "@/components/ShellStamp";
import { useLanguageStore } from "@/store/languageStore";

/** The one sign-in wall for pages that need an account: the same sheet, stamp and button everywhere. */
export function SignInGate({ title, text }: { title: string; text: string }) {
  const isZh = useLanguageStore((state) => state.language) === "zh";

  return (
    <div className="w-full h-full min-h-[60vh] flex items-center justify-center p-6">
      <Paper className="w-full max-w-md text-center px-7 pt-9 pb-8 sm:px-10">
        <Washi pattern="mint" className="-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
        <ShellStamp icon={Lock} tone="mint" className="mx-auto mb-4" />
        <h1 className="font-display font-normal text-[28px] tracking-[0.03em] text-ink mb-2 text-balance">{title}</h1>
        <p className="text-ink-soft mb-6">{text}</p>
        {/* LoginLink returns to this page, query included */}
        <LoginLink className={journalButtonClass("primary", "md", "w-full sm:w-auto sm:px-10")}>
          {isZh ? "去登录" : "Sign in"}
        </LoginLink>
      </Paper>
    </div>
  );
}
