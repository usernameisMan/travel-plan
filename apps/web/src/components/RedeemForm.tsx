"use client";

import React from "react";
import { JournalButton, Washi } from "@/components/journal";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";
import { getCodeTypeName, getPassDescription, MINTABLE_PASS_TYPES } from "@/lib/access";

// Only the pass made today is explained; codes of retired types still redeem as before
const CODE_TYPES = MINTABLE_PASS_TYPES;

/**
 * The code types readers get today, worded by lib/access so every page says the same; shown wherever a reader types a code.
 * A small slip of paper taped under the form.
 */
export function CodeTypeList({ className }: { className?: string }) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const rows = CODE_TYPES.map((type) => [getCodeTypeName(type, isZh), getPassDescription(type, isZh, "reader")]);
  return (
    <div className={cn("j-paper relative mt-3 rounded-card bg-paper-warm px-4 pb-3.5 pt-5 shadow-card -rotate-[0.4deg]", className)}>
      <Washi pattern="dots" className="-top-3 left-6 h-6 w-16 -rotate-6" />
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        {rows.map(([term, desc]) => (
          <div key={term} className="contents">
            <dt className="font-semibold text-ink">{term}</dt>
            <dd className="text-ink-muted text-pretty">{desc}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface RedeemFormProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  submitting: boolean;
  error: string | null;
  /** Signed-out readers see "Sign in and redeem" so the redirect is not a surprise */
  signedIn: boolean;
  disabled?: boolean;
  /** Stretch the button under the field (dialogs on their own) or keep it inline (inside other content) */
  layout?: "stacked" | "inline";
  className?: string;
}

/** One code entry for every place a reader redeems: same field, same rule text, same button wording */
export function RedeemForm({
  id,
  value,
  onValueChange,
  onSubmit,
  submitting,
  error,
  signedIn,
  disabled,
  layout = "inline",
  className,
}: RedeemFormProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const label = signedIn ? (isZh ? "兑换" : "Redeem") : isZh ? "登录并兑换" : "Sign in and redeem";

  // The mint redeem button with the key press (DESIGN.md: Share Code Input / Redeem Button)
  const button = (
    <JournalButton
      type="submit"
      variant="redeem"
      loading={submitting}
      disabled={disabled}
      className={cn("min-h-[52px] text-[17px] tracking-[0.1em]", layout === "stacked" ? "w-full" : "shrink-0 px-6")}
    >
      {label}
    </JournalButton>
  );

  return (
    <form onSubmit={onSubmit} className={cn("space-y-2", className)} noValidate>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {isZh ? "分享码" : "Code"}
      </label>
      <div className={cn(layout === "inline" && "flex gap-2.5")}>
        <input
          id={id}
          value={value}
          onChange={(e) => onValueChange(e.target.value.toUpperCase())}
          placeholder="PPG-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          // Fredoka for the code; dashed until focused, then solid mint, as on the homepage redeem strip
          className="j-field h-[52px] min-w-0 flex-1 border-dashed font-round text-[17px] font-semibold uppercase tracking-[0.06em] placeholder:font-medium focus:border-solid focus:border-mint-deep focus:shadow-[0_0_0_4px_rgb(var(--j-mint)/0.2)] aria-[invalid=true]:border-solid"
        />
        {layout === "inline" && button}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-peach-deep">
          {error}
        </p>
      )}
      <p id={hintId} className="text-xs text-ink-muted">
        {isZh ? "每个分享码只能用一次。" : "Each code works once."}
      </p>
      {layout === "stacked" && <div className="pt-1">{button}</div>}
    </form>
  );
}
