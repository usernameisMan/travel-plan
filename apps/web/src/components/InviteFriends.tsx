"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Check, Copy, Gift, Share2 } from "lucide-react";
import {
  OPEN_INVITE_EVENT,
  claimPendingInvite,
  hasSeenInviteIntro,
  inviteLink,
  markInviteIntroSeen,
  useMyReferrals,
  type MyReferrals,
} from "@/lib/referral";
import { useAnnouncementOpen } from "@/lib/announcement";
import { canUseShareSheet, copyText, shareLink } from "@/lib/shareLink";
import { useTranslation } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { JournalButton, Paper, Washi } from "@/components/journal";
import { toast } from "@/components/ui/toaster";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Strings = ReturnType<typeof useTranslation>;

function fill(text: string, info: Pick<MyReferrals, "rewardCredits" | "minStopsPerDay" | "monthlyCap">) {
  return text
    .replace("{credits}", String(info.rewardCredits))
    .replace("{stops}", String(info.minStopsPerDay))
    .replace("{cap}", String(info.monthlyCap));
}

/** The invite link; copying or sending it adds the promo text in front */
function InviteLinkField({ uid, t }: { uid: number; t: Strings }) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(uid);
  const message = t.inviteMessage.replace("{link}", link);
  const showCopied = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const copy = async () => {
    if (await copyText(message)) showCopied();
    else toast.error(t.inviteCopyFailed);
  };
  const send = async () => {
    const result = await shareLink({ url: link, text: message });
    if (result === "copied") showCopied();
    else if (result === "failed") toast.error(t.inviteCopyFailed);
  };
  return (
    <div>
      <label htmlFor={`invite-link-${uid}`} className="text-xs font-bold text-ink-soft">
        {t.inviteLinkLabel}
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
        <input
          id={`invite-link-${uid}`}
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="j-field min-w-0 flex-1 font-round text-sm"
        />
        <JournalButton type="button" variant="primary" onClick={copy} className="sm:flex-shrink-0">
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? t.inviteCopied : t.inviteCopy}
        </JournalButton>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{t.inviteCopyHint}</p>
      {canUseShareSheet() && (
        <JournalButton type="button" variant="paper" onClick={send} className="mt-2 w-full">
          <Share2 className="h-4 w-4" aria-hidden="true" />
          {t.inviteSend}
        </JournalButton>
      )}
      <span role="status" className="sr-only">
        {copied ? t.inviteCopied : ""}
      </span>
    </div>
  );
}

function InviteRules({ info, t }: { info: MyReferrals; t: Strings }) {
  return (
    <div>
      <p className="text-xs font-bold text-ink-soft">{t.inviteRulesTitle}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
        <li>{t.inviteRuleNew}</li>
        <li>{fill(t.inviteRuleRoute, info)}</li>
        <li>{t.inviteRuleEmail}</li>
        <li>{fill(t.inviteRuleCap, info)}</li>
      </ul>
    </div>
  );
}

/**
 * Mounted once in the root layout: binds an accepted invite (/invite/[uid]) after sign-in, shows the
 * invite dialog once to a brand-new account, and opens it from openInvite() (the account menu).
 */
export function InviteHost() {
  const { isAuthenticated } = useAuth0();
  const token = useAuthStore((state) => state.token);
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [open, setOpen] = useState(false);
  const [isIntro, setIsIntro] = useState(false);
  const [ready, setReady] = useState(false);
  const claimed = useRef(false);
  const referrals = useMyReferrals(ready);
  const { reload } = referrals;
  // One dialog at a time: the invite waits until the announcement is closed
  const announcementOpen = useAnnouncementOpen((state) => state.open);

  // Bind first, then read the numbers, so a just-bound account is already counted
  useEffect(() => {
    if (!isAuthenticated || !token || claimed.current) return;
    claimed.current = true;
    claimPendingInvite().finally(() => setReady(true));
  }, [isAuthenticated, token]);

  const data = referrals.data;
  useEffect(() => {
    if (!data?.newAccount || typeof data.uid !== "number" || hasSeenInviteIntro(data.uid)) return;
    markInviteIntroSeen(data.uid);
    setIsIntro(true);
    setOpen(true);
  }, [data]);

  useEffect(() => {
    const onOpen = () => {
      setIsIntro(false);
      setOpen(true);
      reload();
    };
    window.addEventListener(OPEN_INVITE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_INVITE_EVENT, onOpen);
  }, [reload]);

  return (
    <Dialog open={open && !announcementOpen} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 pr-6 text-left font-display text-[22px] font-normal leading-snug text-ink sm:text-[26px]">
            <Gift className="mt-1 h-5 w-5 flex-shrink-0 text-peach-deep" aria-hidden="true" />
            {isIntro ? t.inviteNewTitle : t.inviteTitle}
          </DialogTitle>
          <DialogDescription className="text-left text-sm leading-relaxed text-ink-soft">
            {data ? fill(t.inviteIntro, data) : referrals.unavailable ? t.inviteUnavailable : t.inviteLoading}
          </DialogDescription>
        </DialogHeader>
        {data && typeof data.uid === "number" ? (
          <div className="space-y-4">
            <InviteLinkField uid={data.uid} t={t} />
            <InviteRules info={data} t={t} />
          </div>
        ) : (
          !referrals.unavailable && (
            <div role="status" className="h-[96px] rounded-control border-2 border-dashed border-ink/20" aria-label={t.loading} />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The invite card on the credits page: link and rules only (the invited count lives in the account menu) */
export function InviteCard() {
  const { isAuthenticated } = useAuth0();
  const token = useAuthStore((state) => state.token);
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const { data, unavailable } = useMyReferrals(isAuthenticated && Boolean(token));

  if (!isAuthenticated || unavailable || !data || typeof data.uid !== "number") return null;

  return (
    <Paper className="relative p-5 sm:p-6">
      <Washi pattern="dots" className="-top-3 left-6 w-24 -rotate-2" />
      <h2 className="flex items-center gap-2 font-display text-[22px] font-normal text-ink">
        <Gift className="h-5 w-5 text-peach-deep" aria-hidden="true" />
        {t.inviteTitle}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{fill(t.inviteIntro, data)}</p>
      <div className="mt-4 space-y-4">
        <InviteLinkField uid={data.uid} t={t} />
        <InviteRules info={data} t={t} />
      </div>
    </Paper>
  );
}
