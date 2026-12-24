"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { currentPath, getLoginHref } from "@/lib/loginHref";

/**
 * Signs in and brings the visitor back to this page (query included). A click starts the
 * login at once (see useAuth: the phone form on Chinese pages, Auth0 on English ones); /login stays as the
 * href for new tabs and for clicks before the session is known.
 */
export function LoginLink({ className, children }: { className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const { login, isLoading } = useAuth();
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
    login({ returnTo: currentPath() });
  };

  return (
    <Link href={href} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
}
