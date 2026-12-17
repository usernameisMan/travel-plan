"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/** The three code types, in the words GLOSSARY.md uses; shown wherever a reader types a code */
export function CodeTypeList({ className }: { className?: string }) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const rows = isZh
    ? [
        ["1 日码", "兑换后 24 小时内可查看这条路线"],
        ["永久卡", "完整路线永久保存到你的账号"],
        ["阅读订阅码", "30 天内可查看这位创作者的全部公开路线"],
      ]
    : [
        ["1-day code", "Open this route for 24 hours"],
        ["Permanent code", "Keep the full route in your account"],
        ["Reader pass", "All of this creator's public routes for 30 days"],
      ];
  return (
    <dl className={cn("space-y-1.5 text-sm", className)}>
      {rows.map(([term, desc]) => (
        <div key={term} className="flex justify-between gap-4">
          <dt className="shrink-0 font-semibold text-gray-800">{term}</dt>
          <dd className="text-right text-gray-500">{desc}</dd>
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
