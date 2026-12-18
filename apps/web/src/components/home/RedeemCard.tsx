"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { getRedeemEntryHref } from "@/lib/redeem";
import s from "./home.module.css";

/**
 * The reader's way in. This card only carries the code: the shared redeem dialog on the Routes
 * page (components/RedeemCodeButton, which reads ?code=) checks it, signs the reader in when
 * needed and explains the result, so the rules live in one place.
 */
export function RedeemCard({ isZh }: { isZh: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) {
      setError(true);
      return;
    }
    router.push(getRedeemEntryHref(value));
  };

  return (
    <section id="redeem" className={s.redeemSec} aria-labelledby="redeem-h">
      <div data-paper data-rv className={cn(s.paper, s.redeem, s.rv)}>
        <div data-imps className={s.imps} aria-hidden="true" />
        <span className={cn(s.washi, s.grid, s.w1)} data-par="-.05" aria-hidden="true" />
        <div>
          <h2 id="redeem-h">{isZh ? "手里有分享码？" : "Have a share code?"}</h2>
          <p className={s.rl}>
            {isZh ? "输入创作者给你的码，就能看到完整地图，跟着导航走。" : "Enter the code a creator gave you to open the full map and follow it."}
          </p>
        </div>
        <form onSubmit={submit} noValidate>
          <label className={s.sr} htmlFor="home-redeem-code">
            {isZh ? "分享码" : "Share code"}
          </label>
          <div className={s.rrow}>
            <input
              id="home-redeem-code"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="PPG-XXXX-XXXX"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (e.target.value.trim()) setError(false);
              }}
              aria-describedby="home-redeem-msg"
              aria-invalid={error || undefined}
            />
            <button className={s.rgo} type="submit">
              {isZh ? "兑换" : "Redeem"}
            </button>
          </div>
          <p className={s.rmsg} id="home-redeem-msg" aria-live="polite">
            {error && (isZh ? "先输入分享码，比如 PPG-8K4M-9X2P。" : "Enter a code first, like PPG-8K4M-9X2P.")}
          </p>
        </form>
      </div>
    </section>
  );
}
