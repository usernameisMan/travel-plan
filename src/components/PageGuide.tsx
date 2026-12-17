"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Coins, HelpCircle, KeyRound, Map as MapIcon, X } from "lucide-react";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/** The three pages a creator moves between: make a route, turn it into codes, top up credits for codes */
export type GuidePage = "packets" | "creator" | "credits";

type Copy = { zh: string; en: string };

type GuideContent = {
  title: Copy;
  intro: Copy;
  steps: Copy[];
  /** How money moves; stated plainly because it decides whether a creator bothers */
  money: Copy;
};

// Order follows what a creator needs first: credits come before codes, codes before selling
const FLOW: { page: GuidePage; href: string; icon: ReactNode; name: Copy; role: Copy }[] = [
  {
    page: "packets",
    href: "/packets",
    icon: <MapIcon className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "我的旅行计划", en: "My plans" },
    role: { zh: "做路线、设分享方式", en: "Make routes, set sharing" },
  },
  {
    page: "credits",
    href: "/credits",
    icon: <Coins className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "购买积分", en: "Buy credits" },
    role: { zh: "生成分享码要用积分", en: "Codes cost credits" },
  },
  {
    page: "creator",
    href: "/creator",
    icon: <KeyRound className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "分享码管理", en: "Access codes" },
    role: { zh: "生成分享码、直接授权", en: "Make codes, grant access" },
  },
];

const CONTENT: Record<GuidePage, GuideContent> = {
  packets: {
    title: { zh: "我的旅行计划怎么用", en: "How My plans works" },
    intro: {
      zh: "三步：做一条路线，看看效果，再决定给谁看。",
      en: "Three steps: make a route, check it, then choose who can see it.",
    },
    steps: [
      {
        zh: "点「创建新计划」，在地图上搜地点或点 +，按天排好站点",
        en: "Tap “Create New Plan”, search or tap + on the map, and arrange stops by day",
      },
      {
        zh: "卡片上点「查看路线」看全貌，点铅笔图标继续编辑",
        en: "On a card, tap “View route” to see it all, or the pencil icon to keep editing",
      },
      {
        zh: "点「分享管理」选分享方式：仅自己可见、链接分享、免费公开或凭码解锁",
        en: "Tap “Sharing” to pick who can see it: only you, anyone with the link, public, or code-gated",
      },
    ],
    money: {
      zh: "想靠路线赚钱：设成「凭码解锁」，再到「分享码管理」用积分生成分享码，读者向你买码。收款在站外进行，平台不抽成。",
      en: "To earn from a route: make it code-gated, then spend credits on codes in “Access codes” and sell them to readers. Payment happens off the site and the platform takes no cut.",
    },
  },
  creator: {
    title: { zh: "分享码管理怎么用", en: "How Access codes works" },
    intro: {
      zh: "读者兑换分享码后，才能看到你凭码解锁的路线。每个码只能用一次。",
      en: "Readers redeem a code to open your code-gated routes. Each code works once.",
    },
    steps: [
      {
        zh: "选一条路线，用积分生成 1 日码（1 积分）、永久卡（6 积分）或阅读订阅码（6 积分）。生成后，这条路线会设为凭码解锁",
        en: "Pick a route and spend credits on 1-day codes (1), permanent codes (6) or reader passes (6). The route becomes code-gated",
      },
      {
        zh: "复制或导出分享码，发给向你买码的读者",
        en: "Copy or export the codes and send them to readers who buy from you",
      },
      {
        zh: "也可以输入对方的用户名直接授权，每次用掉一个同类型的未使用分享码",
        en: "Or enter a reader’s username to grant access directly; each grant uses one unused code of that type",
      },
    ],
    money: {
      zh: "平台只卖积分。分享码卖多少钱由你定，收款在站外进行，平台不抽成。",
      en: "The platform only sells credits. You set the price of your codes, payment happens off the site, and there is no cut.",
    },
  },
  credits: {
    title: { zh: "积分怎么用", en: "How credits work" },
    intro: {
      zh: "积分用来生成分享码、直接授权读者，也能换成 AI 点数。积分不会过期。",
      en: "Credits pay for codes, direct grants and AI points. They never expire.",
    },
    steps: [
      { zh: "选一个积分包并付款", en: "Pick a credit pack and pay" },
      { zh: "积分通常几秒内到账，显示在「我的积分」里", en: "Credits usually arrive within seconds and show under “Your credits”" },
      {
        zh: "到「分享码管理」生成分享码，或在本页下方兑换 AI 点数（1 积分 = 1000 点）",
        en: "Make codes in “Access codes”, or swap for AI points below (1 credit = 1,000 points)",
      },
    ],
    money: {
      zh: "1 日码 1 积分，永久卡和阅读订阅码各 6 积分。分享码卖给读者的钱归你，平台不抽成。",
      en: "A 1-day code costs 1 credit; permanent codes and reader passes cost 6. Money from selling codes is yours, with no cut.",
    },
  },
};

const storageKey = (page: GuidePage) => `planpingo:page-guide:${page}`;

/** First-visit walkthrough for pages people may open without seeing the home page; dismissal is kept per page */
export function PageGuide({ page, className }: { page: GuidePage; className?: string }) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const pick = (copy: Copy) => (isZh ? copy.zh : copy.en);
  // Start hidden so the card does not flash before localStorage is read
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setOpen(window.localStorage.getItem(storageKey(page)) !== "1");
    } catch {
      setOpen(true);
    }
    setReady(true);
  }, [page]);

  const close = () => {
    setOpen(false);
    try {
      window.localStorage.setItem(storageKey(page), "1");
    } catch {}
  };

  const reopen = () => {
    setOpen(true);
    try {
      window.localStorage.removeItem(storageKey(page));
    } catch {}
  };

  if (!ready) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={reopen}
        className={cn(
          "inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 transition-colors",
          className
        )}
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
        {isZh ? "这页怎么用？" : "How does this page work?"}
      </button>
    );
  }

  const content = CONTENT[page];

  return (
    <section
      aria-labelledby={`page-guide-${page}`}
      className={cn("relative rounded-2xl border border-brand-100 bg-white p-4 sm:p-5 shadow-sm", className)}
    >
      <button
        type="button"
        onClick={close}
        aria-label={isZh ? "关闭说明" : "Close guide"}
        className="absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="pr-10">
        <h2 id={`page-guide-${page}`} className="text-base sm:text-lg font-bold text-gray-900">
          {pick(content.title)}
        </h2>
        <p className="mt-1 text-sm text-gray-600 leading-relaxed">{pick(content.intro)}</p>
      </div>

      <ol className="mt-4 space-y-2.5">
        {content.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 tabular-nums">
              {i + 1}
            </span>
            <p className="text-sm text-gray-800 leading-relaxed">{pick(step)}</p>
          </li>
        ))}
      </ol>

      <p className="mt-4 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-900 leading-relaxed">{pick(content.money)}</p>

      <nav aria-label={isZh ? "创作者相关页面" : "Creator pages"} className="mt-4">
        <ol className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-1">
          {FLOW.map((item, i) => {
            const isHere = item.page === page;
            const inner = (
              <>
                <span className={isHere ? "text-brand-700" : "text-gray-500"}>{item.icon}</span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold">{pick(item.name)}</span>
                  <span className="block text-xs text-gray-500">{pick(item.role)}</span>
                </span>
              </>
            );
            return (
              <li key={item.page} className="flex items-center gap-1 sm:flex-1">
                {isHere ? (
                  <span
                    aria-current="page"
                    className="flex flex-1 items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-brand-900"
                  >
                    {inner}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="flex flex-1 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-gray-800 hover:border-brand-200 hover:bg-brand-50 transition-colors"
                  >
                    {inner}
                  </Link>
                )}
                {i < FLOW.length - 1 && (
                  <ChevronRight className="hidden sm:block w-4 h-4 shrink-0 text-gray-300" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={close}
          className="min-h-[44px] rounded-xl px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50 transition-colors"
        >
          {isZh ? "知道了" : "Got it"}
        </button>
      </div>
    </section>
  );
}
