"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { Gift } from "lucide-react";
import { JournalButton, Paper, Washi, journalButtonClass } from "@/components/journal";
import { ShellStamp } from "@/components/ShellStamp";
import { toast } from "@/components/ui/toaster";
import { useTranslation } from "@/lib/i18n";
import { rememberInvite } from "@/lib/referral";
import { startLogin } from "@/lib/startLogin";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useLanguageStore } from "@/store/languageStore";

// A new account starts with its first route
const AFTER_SIGN_UP = "/createTravelPlan";

export function InviteLanding({ inviterUid }: { inviterUid: number }) {
  const { isAuthenticated, isLoading, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [leaving, setLeaving] = useState(false);
  useDocumentTitle(t.inviteLandingTitle);

  const leaveForAuth = async (signUp: boolean) => {
    setLeaving(true);
    try {
      await startLogin(loginWithRedirect, { returnTo: signUp ? AFTER_SIGN_UP : "/packets", language, signUp });
    } catch (error) {
      console.error("Could not open the sign-in page:", error);
      toast.error(t.inviteLandingFailed);
    } finally {
      // The page may also come back from the back-forward cache, so never leave the buttons disabled
      setLeaving(false);
    }
  };

  // The inviter is only remembered here, once the visitor agrees; InviteHost binds it after sign-up
  const accept = () => {
    rememberInvite(inviterUid);
    leaveForAuth(true);
  };

  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <Paper className="w-full max-w-md px-7 pb-8 pt-9 sm:px-10">
        <Washi pattern="dots" className="-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
        <div className="text-center">
          <ShellStamp icon={Gift} tone="peach" className="mx-auto mb-4" />
          <h1 className="text-balance font-display text-[26px] font-normal leading-snug tracking-[0.03em] text-ink">
            {t.inviteLandingTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t.inviteLandingLead}</p>
        </div>

        <ul className="mt-6 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink">
          <li>{t.inviteLandingPointPlan}</li>
          <li>{t.inviteLandingPointFollow}</li>
          <li>{t.inviteLandingPointShare}</li>
        </ul>

        {isAuthenticated ? (
          <div className="mt-7">
            <p role="status" className="text-center text-sm leading-relaxed text-ink-soft">
              {t.inviteLandingSignedIn}
            </p>
            <Link href="/packets" className={journalButtonClass("primary", "md", "mt-4 w-full")}>
              {t.inviteLandingMyRoutes}
            </Link>
          </div>
        ) : (
          <div className="mt-7 flex flex-col gap-3">
            <JournalButton variant="primary" loading={isLoading || leaving} onClick={accept} className="w-full">
              {t.inviteLandingAccept}
            </JournalButton>
            <JournalButton
              variant="ghost"
              disabled={isLoading || leaving}
              onClick={() => leaveForAuth(false)}
              className="w-full"
            >
              {t.inviteLandingSignIn}
            </JournalButton>
            <p className="text-center text-xs leading-relaxed text-ink-muted">{t.inviteLandingNote}</p>
          </div>
        )}
      </Paper>
    </div>
  );
}
