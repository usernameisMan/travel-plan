"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { currentPath, getLoginHref } from "@/lib/loginHref";

/** A link to /login that brings the visitor back to this page (query included) after signing in */
export function LoginLink({ className, children }: { className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [href, setHref] = useState("/login");
  // Read the URL after mount: the server render has no window
  useEffect(() => {
    setHref(getLoginHref(currentPath()));
  }, [pathname]);

  // The query can change without a pathname change, so build the target again on click
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    router.push(getLoginHref(currentPath()));
  };

  return (
    <Link href={href} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
}
