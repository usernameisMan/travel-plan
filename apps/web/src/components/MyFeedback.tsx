"use client";

import React, { useEffect } from "react";
import { MessageSquare, Plus } from "lucide-react";
import { MY_FEEDBACK_ANCHOR, openFeedback, useMyFeedback, type FeedbackStatus } from "@/lib/feedback";
import { useTranslation } from "@/lib/i18n";
import { useLanguageStore } from "@/store/languageStore";
import { JournalButton, Paper } from "@/components/journal";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  open: "border-ink/35 text-ink-soft",
  accepted: "border-sky-deep text-sky-deep bg-sky/15",
  resolved: "border-mint-deep text-mint-deep bg-mint/15",
};

/**
 * The profile page's "My feedback" sheet: every item the user sent and the status an admin gave it.
 * Hidden while the backend has no feedback API yet.
 */
export function MyFeedback() {
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const isZh = language === "zh";
  const { items, hasPending, loaded, unavailable } = useMyFeedback();

  // Links from the feedback dialog land on /profile#my-feedback; the sheet appears after the page loads
  useEffect(() => {
    if (!loaded || window.location.hash !== `#${MY_FEEDBACK_ANCHOR}`) return;
    document.getElementById(MY_FEEDBACK_ANCHOR)?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (unavailable) return null;

  const statusLabel: Record<FeedbackStatus, string> = {
    open: t.feedbackStatusOpen,
    accepted: t.feedbackStatusAccepted,
    resolved: t.feedbackStatusResolved,
  };
  const statusHint: Record<FeedbackStatus, string> = {
    open: t.feedbackStatusOpenHint,
    accepted: t.feedbackStatusAcceptedHint,
    resolved: t.feedbackStatusResolvedHint,
  };
  const formatTime = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(isZh ? "zh-CN" : "en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

  return (
    <Paper id={MY_FEEDBACK_ANCHOR} className="shadow-card scroll-mt-24 p-5 sm:p-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl text-ink flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-mint-deep" aria-hidden="true" />
          {t.myFeedbackTitle}
          <span className="font-round font-semibold tabular-nums text-ink text-base">{items.length}</span>
        </h2>
        {loaded && !hasPending && (
          <JournalButton variant="paper" onClick={openFeedback} className="px-4 text-sm">
            <Plus className="w-4 h-4" aria-hidden="true" />
            {t.myFeedbackNew}
          </JournalButton>
        )}
      </div>

      {!loaded ? (
        <div role="status" aria-label={t.loading} className="h-16 rounded-card border-[1.5px] border-dashed border-ink/15" />
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-soft py-2">
          {t.myFeedbackEmpty} <span className="text-ink-muted">{t.feedbackWhereToCheck}</span>
        </p>
      ) : (
        <ul className="divide-y-[1.5px] divide-dashed divide-ink/15 stagger-in">
          {items.map((item) => (
            <li key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "text-micro px-2 py-0.5 rounded-code border-[1.5px] font-semibold",
                    STATUS_STYLE[item.status] || STATUS_STYLE.open
                  )}
                >
                  {statusLabel[item.status] || item.status}
                </span>
                <span className="text-xs text-ink-muted">{statusHint[item.status]}</span>
                <span className="text-xs text-ink-muted tabular-nums sm:ml-auto">
                  {t.myFeedbackSentAt} {formatTime(item.createdAt)}
                </span>
              </div>
              {/* What the user typed, shown as plain text */}
              <p className="text-sm text-ink whitespace-pre-wrap break-words leading-relaxed">{item.content}</p>
            </li>
          ))}
        </ul>
      )}
    </Paper>
  );
}
