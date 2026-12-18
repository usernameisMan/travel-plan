"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { BookOpen, ChevronRight } from "lucide-react";
import { formatPassEnd, isPassActive } from "@/lib/access";
import { getCreatorHref, getCreatorName, type CreatorRef } from "@/lib/creators";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

interface Subscription {
  creator: CreatorRef;
  expiresAt: string;
}

interface MySubscriptionsProps {
  /** Change it to load again, for example after a code was redeemed */
  reloadKey?: unknown;
  activeOnly?: boolean;
  className?: string;
}

/** Creators the reader subscribed to. Shows nothing until there is at least one. */
export function MySubscriptions({ reloadKey, activeOnly = false, className }: MySubscriptionsProps) {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        if (!useAuthStore.getState().token) {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        }
        const res = await http.get<{ data?: Subscription[] }>("/api/marketplace/my/subscriptions");
        if (!cancelled) setSubscriptions(res?.data || []);
      } catch (error) {
        // The page around it stays useful without this list
        console.error("Failed to load subscriptions:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, getAccessTokenSilently, reloadKey]);

  const shown = activeOnly ? subscriptions.filter((item) => isPassActive(item.expiresAt)) : subscriptions;
  if (shown.length === 0) return null;

  return (
    <section aria-labelledby="my-subscriptions" className={className}>
      <h2 id="my-subscriptions" className="text-base font-bold text-gray-900 flex items-center gap-2">
        <BookOpen className="w-4 h-4 text-brand-600" aria-hidden="true" />
        {isZh ? "我的阅读订阅" : "My subscriptions"}
      </h2>
      <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 stagger-in">
        {shown.map(({ creator, expiresAt }) => {
          const active = isPassActive(expiresAt);
          return (
            <li key={creator.id}>
              <Link
                href={getCreatorHref(creator)}
                className="rounded-2xl border border-brand-100 hover:border-brand-300 bg-white p-4 flex items-center justify-between gap-3 transition-colors"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-sm text-gray-900 truncate">{getCreatorName(creator, isZh)}</span>
                  <span className={cn("block text-xs mt-0.5", active ? "text-gray-500" : "text-amber-700")}>
                    {active
                      ? `${isZh ? "有效期至" : "Until"} ${formatPassEnd(expiresAt, isZh)}`
                      : isZh
                      ? "订阅已到期"
                      : "Subscription ended"}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-brand-500 flex-shrink-0" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
