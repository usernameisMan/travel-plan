"use client";

import { ShieldCheck } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Language } from "@/store/languageStore";

interface CreatorProtectionNoteProps {
  language: Language;
  /** Add the line on what credits pay for (credits page) */
  withWhyPay?: boolean;
  className?: string;
}

/**
 * Why a code-gated route protects a creator's work better than a Word / PDF / Excel file.
 * Shown where creators decide to pay: credits page and access codes page.
 */
export function CreatorProtectionNote({ language, withWhyPay = false, className }: CreatorProtectionNoteProps) {
  const t = useTranslation(language);
  return (
    <aside
      className={cn(
        "rounded-card border-[1.5px] border-dashed border-mint-deep/50 bg-mint/[0.08] px-4 py-3 sm:px-5 sm:py-4 flex items-start gap-3",
        className
      )}
    >
      <ShieldCheck className="w-5 h-5 mt-0.5 text-mint-deep flex-shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-bold text-ink">{t.protectTitle}</p>
        <p className="text-sm text-ink-soft leading-relaxed">{t.protectBody}</p>
        {withWhyPay && <p className="text-sm text-ink leading-relaxed">{t.protectWhyPay}</p>}
      </div>
    </aside>
  );
}
