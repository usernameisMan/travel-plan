"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Coins, HelpCircle, KeyRound, Map as MapIcon, X } from "lucide-react";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/** The three pages a creator moves between: make a route, turn it into codes, top up credits for codes */
export type GuidePage = "packets" | "creator" | "credits";

type Copy = { zh: string; en: string };

type GuideContent = {
  emoji: string;
  title: Copy;
  intro: Copy;
  steps: { emoji: string; text: Copy }[];
  money: Copy;
};

const FLOW: { page: GuidePage; href: string; icon: ReactNode; name: Copy; role: Copy }[] = [
  {
    page: "packets",
    href: "/packets",
    icon: <MapIcon className="w-5 h-5" aria-hidden="true" />,
    name: { zh: "我的旅行计划", en: "My plans" },
    role: { zh: "做路线", en: "Make routes" },
  },
  {
    page: "creator",
    href: "/creator",
    icon: <KeyRound className="w-5 h-5" aria-hidden="true" />,
    name: { zh: "分享码管理", en: "Access codes" },
    role: { zh: "生成解锁码", en: "Make codes" },
  },
  {
    page: "credits",
    href: "/credits",
    icon: <Coins className="w-5 h-5" aria-hidden="true" />,
    name: { zh: "购买积分", en: "Buy credits" },
    role: { zh: "给生码充电", en: "Power up codes" },
  },
];

const CONTENT: Record<GuidePage, GuideContent> = {
  packets: {
    emoji: "🗺️",
    title: { zh: "这里是你的路线小仓库", en: "This is your route box" },
    intro: {
      zh: "你画过的每一条旅行路线都放在这里，像把画好的地图收进抽屉。",
      en: "Every trip map you have drawn lives here, like drawings kept in a drawer.",
    },
    steps: [
      {
        emoji: "✏️",
        text: { zh: "点「创建新计划」，在地图上点一点，标出要去的地方", en: "Tap “Create New Plan” and tap the map to mark places you want to go" },
      },
      {
        emoji: "👀",
        text: { zh: "点卡片上的「查看」「编辑」，随时看、随时改", en: "Use “View” and “Edit” on a card to look or change it any time" },
      },
      {
        emoji: "🔗",
        text: {
          zh: "点「分享」，可以发给朋友，也可以设成「凭码解锁」",
          en: "Tap “Share” to send it to friends, or lock it so people need a code",
        },
      },
    ],
    money: {
      zh: "小秘密：好玩的路线设成「凭码解锁」，再去「分享码管理」做码卖给读者，赚的钱全归你！",
      en: "Little secret: set a great route to “Code-Gated”, make codes in “Access codes” and sell them to readers. You keep all the money!",
    },
  },
  creator: {
    emoji: "🔑",
    title: { zh: "这里是做「钥匙」的地方", en: "This is where you make keys" },
    intro: {
      zh: "分享码就像一把钥匙：别人拿到钥匙，才能打开你上锁的路线。",
      en: "An access code is like a key: only people with the key can open your locked route.",
    },
    steps: [
      {
        emoji: "🔒",
        text: {
          zh: "先在「我的旅行计划」里把路线设成「凭码解锁」",
          en: "First set a route in “My plans” to “Code-Gated”",
        },
      },
      {
        emoji: "🪄",
        text: {
          zh: "在这里用积分生成码：1 日码、永久卡、阅读订阅码，还能导出",
          en: "Use credits here to make codes: 1-day, permanent or reader pass, then export them",
        },
      },
      {
        emoji: "🎁",
        text: {
          zh: "把码发给读者，或者输入对方用户名直接授权",
          en: "Give codes to readers, or type their username to let them in directly",
        },
      },
    ],
    money: {
      zh: "钥匙可以卖！读者付钱给你买码，平台一分不抽，赚多少都是你的。",
      en: "Keys can be sold! Readers pay you for codes. The platform takes nothing, so it is all yours.",
    },
  },
  credits: {
    emoji: "🪙",
    title: { zh: "这里是买积分的小商店", en: "This is the credit shop" },
    intro: {
      zh: "积分像游戏币，用来做分享码、直接授权，还能换 AI 点数。买了永远不会过期。",
      en: "Credits are like game coins: use them for codes, direct grants and AI points. They never expire.",
    },
    steps: [
      {
        emoji: "🛒",
        text: { zh: "挑一个积分包，点购买并付款", en: "Pick a credit pack, tap buy and pay" },
      },
      {
        emoji: "⚡",
        text: { zh: "积分几秒就到账，在上面「我的积分」里能看到", en: "Credits arrive in seconds. See them under “Your credits”" },
      },
      {
        emoji: "🔑",
        text: {
          zh: "去「分享码管理」用积分生成码，或者在下面换成 AI 点数",
          en: "Go to “Access codes” to turn credits into codes, or swap them for AI points below",
        },
      },
    ],
    money: {
      zh: "1 个积分就能做 1 个 1 日码。码卖给读者的钱全归你，平台只卖积分，一分不抽。",
      en: "1 credit makes one 1-day code. Money from selling codes is all yours. We only sell credits and take no cut.",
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
          "inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-100 transition-colors",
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
      aria-label={isZh ? "页面小教程" : "Page guide"}
      className={cn(
        "page-guide-pop relative overflow-hidden rounded-3xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-brand-100 p-5 sm:p-6",
        className
      )}
    >
      <button
        type="button"
        onClick={close}
        aria-label={isZh ? "关闭教程" : "Close guide"}
        className="absolute right-3 top-3 rounded-full p-1.5 text-gray-500 hover:bg-white hover:text-gray-800 transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="flex items-start gap-3 pr-8">
        <span className="page-guide-bounce text-4xl leading-none select-none" aria-hidden="true">
          {content.emoji}
        </span>
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">{pick(content.title)}</h2>
          <p className="mt-1 text-sm sm:text-base text-gray-700 leading-relaxed">{pick(content.intro)}</p>
        </div>
      </div>

      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {content.steps.map((step, i) => (
          <li
            key={i}
            className="page-guide-step flex items-start gap-3 rounded-2xl bg-white/90 border border-brand-100 p-3 shadow-sm"
            style={{ animationDelay: `${150 + i * 180}ms` }}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
              {i + 1}
            </span>
            <p className="text-sm text-gray-800 leading-relaxed">
              <span className="mr-1" aria-hidden="true">
                {step.emoji}
              </span>
              {pick(step.text)}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
          {isZh ? "这三页是一条路：" : "These three pages work together:"}
        </p>
        <div className="mt-2 flex flex-col sm:flex-row sm:items-stretch gap-2">
          {FLOW.map((item, i) => {
            const isHere = item.page === page;
            const card = (
              <div
                className={cn(
                  "flex h-full items-center gap-2 rounded-2xl border px-3 py-2 transition-colors",
                  isHere
                    ? "border-brand-600 bg-brand-600 text-white shadow-md"
                    : "border-brand-200 bg-white text-gray-800 hover:border-brand-400 hover:bg-brand-50"
                )}
              >
                <span className={isHere ? "text-white" : "text-brand-600"}>{item.icon}</span>
                <span className="text-sm leading-tight">
                  <span className="block font-semibold">{pick(item.name)}</span>
                  <span className={cn("block text-xs", isHere ? "text-brand-100" : "text-gray-500")}>
                    {isHere ? (isZh ? "你在这里 · " : "You are here · ") : ""}
                    {pick(item.role)}
                  </span>
                </span>
              </div>
            );
            return (
              <div key={item.page} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:flex-1">
                {isHere ? (
                  <div className="sm:flex-1" aria-current="page">
                    {card}
                  </div>
                ) : (
                  <Link href={item.href} className="sm:flex-1 block">
                    {card}
                  </Link>
                )}
                {i < FLOW.length - 1 && (
                  <span
                    className="page-guide-arrow self-center text-brand-500 text-lg font-bold rotate-90 sm:rotate-0"
                    aria-hidden="true"
                  >
                    ➜
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-sm text-amber-900">
        <span className="page-guide-coin text-lg leading-none" aria-hidden="true">
          💰
        </span>
        <span>{pick(content.money)}</span>
      </p>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={close}
          className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
        >
          {isZh ? "知道了" : "Got it"}
        </button>
      </div>
    </section>
  );
}
