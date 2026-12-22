"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { Megaphone } from "lucide-react";
import {
  fetchAnnouncement,
  markReadInBrowser,
  markReadOnAccount,
  readVersionInBrowser,
  useAnnouncementOpen,
  type Announcement,
} from "@/lib/announcement";
import { useTranslation } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { JournalButton } from "@/components/journal";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Mounted once in the root layout: shows the current announcement when the site is opened, until this
 * version is marked as read. Closing it any other way only hides it for this visit.
 */
export function AnnouncementHost() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useAuth0();
  const hasToken = useAuthStore((state) => Boolean(state.token));
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [dismissed, setDismissed] = useState(false);

  // Wait for the token, so the server can say whether this account has read it
  const ready = !isLoading && (!isAuthenticated || hasToken);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    fetchAnnouncement()
      .then((current) => {
        if (cancelled) return;
        const readHere = Boolean(current) && current!.version <= readVersionInBrowser();
        // Read before signing in, or the earlier request failed: carry it over to the account
        if (current && isAuthenticated && readHere && !current.read) {
          markReadOnAccount(current.version).catch(() => {});
        }
        setAnnouncement(current && !current.read && !readHere ? current : null);
      })
      // Offline, or a backend without announcements yet: nothing to show
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ready, isAuthenticated]);

  // The sign-in hand-off must not be interrupted; it shows on the page that follows
  const onLogin = pathname === "/login" || Boolean(pathname?.startsWith("/login/"));
  const open = Boolean(announcement) && !dismissed && !onLogin;
  useEffect(() => {
    useAnnouncementOpen.setState({ open });
  }, [open]);

  if (!announcement) return null;

  const showEnglish = language === "en" && Boolean(announcement.titleEn && announcement.contentEn);
  const title = showEnglish ? announcement.titleEn : announcement.titleZh;
  const content = showEnglish ? announcement.contentEn : announcement.contentZh;
  const textLang = showEnglish ? "en" : "zh-CN";

  const markRead = () => {
    markReadInBrowser(announcement.version);
    // If this fails, the next visit from this browser sends it again
    if (isAuthenticated) markReadOnAccount(announcement.version).catch(() => {});
    setDismissed(true);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && setDismissed(true)}>
      <DialogContent className="sm:max-w-md max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle
            lang={textLang}
            className="flex items-start gap-2 text-left font-display text-[22px] font-normal leading-snug text-ink sm:text-[26px]"
          >
            <Megaphone className="mt-1 h-5 w-5 flex-shrink-0 text-peach-deep" aria-hidden="true" />
            <span className="min-w-0 break-words">{title}</span>
          </DialogTitle>
        </DialogHeader>
        {/* Plain text written by an admin: React escapes it, only line breaks are kept */}
        <DialogDescription lang={textLang} className="whitespace-pre-wrap break-words text-left text-sm leading-relaxed text-ink-soft">
          {content}
        </DialogDescription>
        <div className="space-y-2">
          <JournalButton variant="primary" className="w-full" onClick={markRead}>
            {t.announcementRead}
          </JournalButton>
          <p className="text-center text-xs leading-relaxed text-ink-muted">{t.announcementHint}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
