"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";
import { getCodeTypeName, getPassDescription, type PassType } from "@/lib/access";

const CODE_TYPES: PassType[] = ["1day", "permanent", "creator_month"];

/** The three code types, worded by lib/access so every page says the same; shown wherever a reader types a code */
export function CodeTypeList({ className }: { className?: string }) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const rows = CODE_TYPES.map((type) => [getCodeTypeName(type, isZh), getPassDescription(type, isZh, "reader")]);
  return (
    <dl className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm", className)}>
      {rows.map(([term, desc]) => (
        <div key={term} className="contents">
          <dt className="font-semibold text-gray-800">{term}</dt>
          <dd className="text-gray-500 text-pretty">{desc}</dd>
        </div>
      ))}
    </dl>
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

  const button = (
    <Button
      type="submit"
      disabled={submitting || disabled}
      className={cn(
        "rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold",
        layout === "stacked" ? "w-full h-11" : "h-11 px-4 shrink-0"
      )}
    >
      {submitting && <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />}
      {label}
    </Button>
  );

  return (
    <form onSubmit={onSubmit} className={cn("space-y-2", className)} noValidate>
      <label htmlFor={id} className="block text-sm font-semibold text-gray-900">
        {isZh ? "分享码" : "Code"}
      </label>
      <div className={cn(layout === "inline" && "flex gap-2")}>
        <Input
          id={id}
          value={value}
          onChange={(e) => onValueChange(e.target.value.toUpperCase())}
          placeholder="PPG-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          className="h-11 flex-1 rounded-xl bg-white font-mono text-base tracking-wider uppercase"
        />
        {layout === "inline" && button}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <p id={hintId} className="text-xs text-gray-500">
        {isZh ? "每个分享码只能用一次。" : "Each code works once."}
      </p>
      {layout === "stacked" && <div className="pt-1">{button}</div>}
    </form>
  );
}
