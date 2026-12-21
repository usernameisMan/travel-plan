"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { CheckCircle2, Clock, MessageSquare } from "lucide-react";
import {
  FEEDBACK_MAX_LENGTH,
  FEEDBACK_MIN_LENGTH,
  MY_FEEDBACK_HREF,
  OPEN_FEEDBACK_EVENT,
  getFeedbackSubmitError,
  submitFeedback,
  useMyFeedback,
  type FeedbackSubmitError,
} from "@/lib/feedback";
import { useTranslation } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { JournalButton, journalButtonClass } from "@/components/journal";
import { LoginLink } from "@/components/LoginLink";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * The one feedback dialog, mounted in the root layout. Every entry point (account menu, site bar,
 * profile page) opens it through openFeedback() in lib/feedback.ts.
 */
export function FeedbackDialogHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, []);
  return <FeedbackDialog open={open} onOpenChange={setOpen} />;
}

function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isAuthenticated, isLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  // Only asks the server while the dialog is open
  const mine = useMyFeedback(open && isAuthenticated);

  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FeedbackSubmitError | null>(null);
  const [sent, setSent] = useState(false);

  // Fresh state each time it opens; a draft that was not sent is kept
  useEffect(() => {
    if (!open) return;
    setSent(false);
    setError(null);
  }, [open]);

  const handleOpenChange = (next: boolean) => {
    if (!next && submitting) return;
    onOpenChange(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length < FEEDBACK_MIN_LENGTH) {
      setError("tooShort");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (!useAuthStore.getState().token) {
        useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
      }
      await submitFeedback(trimmed);
      setContent("");
      setSent(true);
    } catch (err) {
      console.error("Failed to send feedback:", err);
      setError(getFeedbackSubmitError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const errorText =
    error === "tooShort"
      ? t.feedbackTooShort
      : error === "unavailable"
      ? t.feedbackUnavailable
      : error === "failed"
      ? t.feedbackFailed
      : null;
  const pending = !sent && (error === "pending" || mine.hasPending);
  const pendingItem = mine.items.find((item) => item.status !== "resolved");

  const viewMineLink = (variant: "primary" | "paper") => (
    <Link href={MY_FEEDBACK_HREF} onClick={() => onOpenChange(false)} className={journalButtonClass(variant, "md", "w-full")}>
      {t.feedbackViewMine}
    </Link>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        {sent ? (
          <div role="status" className="pt-4 text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-mint-deep bg-mint/15 text-mint-deep" aria-hidden="true">
              <CheckCircle2 className="h-9 w-9" />
            </span>
            <DialogTitle className="mt-4 font-display text-[26px] font-normal leading-tight text-ink">{t.feedbackSentTitle}</DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-relaxed text-ink-soft">{t.feedbackSentText}</DialogDescription>
            <div className="mt-6">{viewMineLink("primary")}</div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-start gap-2 pr-6 text-left font-display text-[22px] font-normal leading-snug text-ink sm:text-[26px]">
                <MessageSquare className="mt-1 h-5 w-5 flex-shrink-0 text-mint-deep" aria-hidden="true" />
                {t.feedbackTitle}
              </DialogTitle>
              <DialogDescription className="text-left text-sm leading-relaxed text-ink-soft">{t.feedbackIntro}</DialogDescription>
            </DialogHeader>

            {!isAuthenticated && !isLoading ? (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-ink-soft">{t.feedbackSignInText}</p>
                <LoginLink className={journalButtonClass("primary", "md", "w-full")}>{t.feedbackSignIn}</LoginLink>
              </div>
            ) : isAuthenticated && !mine.loaded ? (
              <div role="status" className="h-[120px] rounded-control border-2 border-dashed border-ink/20" aria-label={t.loading} />
            ) : pending ? (
              <div className="space-y-4">
                <div className="rounded-card border-[1.5px] border-dashed border-ink/30 bg-butter/15 p-4">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Clock className="h-4 w-4 text-peach-deep" aria-hidden="true" />
                    {t.feedbackPendingTitle}
                  </p>
                  {pendingItem && (
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm text-ink-soft">{pendingItem.content}</p>
                  )}
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">{t.feedbackPendingText}</p>
                </div>
                {viewMineLink("paper")}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <label htmlFor="feedback-content" className="sr-only">
                  {t.feedbackTitle}
                </label>
                <textarea
                  id="feedback-content"
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setError(null);
                  }}
                  maxLength={FEEDBACK_MAX_LENGTH}
                  rows={5}
                  placeholder={t.feedbackPlaceholder}
                  aria-invalid={Boolean(errorText) || undefined}
                  aria-describedby="feedback-hint"
                  disabled={submitting || isLoading}
                  className="j-field min-h-[120px] text-base sm:text-sm"
                />
                <div className="flex items-start justify-between gap-3">
                  <p id="feedback-hint" className="text-xs leading-relaxed text-ink-muted">
                    {t.feedbackWhereToCheck}
                  </p>
                  <span className="flex-shrink-0 font-round text-xs font-semibold tabular-nums text-ink-muted">
                    {content.trim().length}/{FEEDBACK_MAX_LENGTH}
                  </span>
                </div>
                {errorText && (
                  <p role="alert" className="text-sm font-semibold text-peach-deep">
                    {errorText}
                  </p>
                )}
                <JournalButton type="submit" variant="primary" loading={submitting} disabled={isLoading} className="w-full">
                  {t.feedbackSubmit}
                </JournalButton>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
