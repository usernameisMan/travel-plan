"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { currentPath, getLoginHref } from "@/lib/loginHref";
import { startLogin } from "@/lib/startLogin";
import { useLanguageStore } from "@/store/languageStore";

/**
 * Signs in and brings the visitor back to this page (query included). A click goes straight to
 * Auth0; the /login address stays as the href for new tabs and for clicks before Auth0 is ready.
 */
export function LoginLink({ className, children }: { className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const { loginWithRedirect, isLoading } = useAuth0();
  const language = useLanguageStore((state) => state.language);
  const [href, setHref] = useState("/login");
  // Read the URL after mount: the server render has no window
  useEffect(() => {
    setHref(getLoginHref(currentPath()));
  }, [pathname]);

  // The query can change without a pathname change, so read the page again on click
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (isLoading) {
      window.location.assign(getLoginHref(currentPath()));
      return;
    }
    startLogin(loginWithRedirect, { returnTo: currentPath(), language });
  };

  return (
    <Link href={href} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
}
