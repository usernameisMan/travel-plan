"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, Coins, HelpCircle, KeyRound, Map as MapIcon, X } from "lucide-react";
import { useLanguageStore } from "@/store/languageStore";
import { http } from "@/lib/http";
import type { PassType } from "@/lib/access";
import type { CreditStore } from "@/lib/credits";
import { Washi } from "@/components/journal";
import { cn } from "@/lib/utils";

/** The three pages a creator moves between: make a route, turn it into codes, top up credits for codes */
export type GuidePage = "packets" | "creator" | "credits";

type Copy = { zh: string; en: string };

type GuideStep = Copy & {
  /** A few words for the one-line checklist */
  short?: Copy;
};

type GuideContent = {
  title: Copy;
  /** Left out where the page header already says the same thing */
  intro?: Copy;
  steps: GuideStep[];
  /** How money moves; stated plainly because it decides whether a creator bothers */
  money: Copy;
};

// Order follows what a creator needs first: credits come before codes, codes before selling
const FLOW: { page: GuidePage; href: string; icon: ReactNode; name: Copy; role: Copy }[] = [
  {
    page: "packets",
    href: "/packets",
    icon: <MapIcon className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "我的路线", en: "My routes" },
    role: { zh: "做路线、设分享方式", en: "Make routes, set sharing" },
  },
  {
    page: "credits",
    href: "/credits",
    icon: <Coins className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "购买积分", en: "Buy credits" },
    role: { zh: "私密分享与 AI 按需用积分", en: "Credits for private sharing and AI" },
  },
  {
    page: "creator",
    href: "/creator",
    icon: <KeyRound className="w-4 h-4" aria-hidden="true" />,
    name: { zh: "分享码管理", en: "Access codes" },
    role: { zh: "开通 7 天权限、直接授权", en: "Open 7-day passes, grant access" },
  },
];

const CONTENT: Record<GuidePage, GuideContent> = {
  packets: {
    title: { zh: "我的路线怎么用", en: "How My routes works" },
    intro: {
      zh: "三步：做一条路线，选好分享方式，想私密分享就开通 7 天访问权限。",
      en: "Three steps: make a route, choose who can see it, and open 7-day passes to share it privately.",
    },
    steps: [
      {
        zh: "点「创建路线」，在地图上搜地点或点 +，按天排好站点。卡片上点「查看路线」看全貌，点铅笔图标继续编辑",
        en: "Tap “New route”, search or tap + on the map, and arrange stops by day. On a card, tap “View route” to see it all, or the pencil to keep editing",
        short: { zh: "做一条路线", en: "Make a route" },
      },
      {
        zh: "点「分享方式」选谁能看：仅自己可见、免费公开或凭码解锁",
        en: "Tap “Sharing” to pick who can see it: only you, public, or code-gated",
        short: { zh: "选分享方式", en: "Choose sharing" },
      },
      {
        zh: "只想给特定的人看：设成「凭码解锁」，再到「分享码管理」用积分开通 7 天私密访问权限，把邀请链接发给对方",
        en: "To show it to certain people only: make it code-gated, open 7-day private passes in “Access codes”, and send them the invite link",
        short: { zh: "设凭码解锁并开通权限", en: "Code-gate it, open passes" },
      },
    ],
    money: {
      zh: "自己做路线、导航、免费公开都不花钱；私密分享和 AI 额度按需使用积分。",
      en: "Making routes, navigating and sharing publicly are free; credits are only for private sharing and AI, as you need them.",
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
        zh: "选一条路线，开通 7 天私密访问权限[[（每人 {7day} 积分）]]。开通后，这条路线会设为凭码解锁",
        en: "Pick a route and open 7-day private passes[[ ({7day} {7day.unit} per person)]]. The route becomes code-gated",
      },
      {
        zh: "点击生成「一次性专属邀请链接」发给读者，对方点开登录即可自动解锁 7 天查看与导航权限",
        en: "Send a reader a one-time invite link: they open it, sign in, and get 7 days to view and navigate the route",
      },
      {
        zh: "也可以在权限管理中输入对方的用户名直接添加，每次用掉一个未使用的权限",
        en: "Or add a reader by username under access management; each one uses one unused pass",
      },
    ],
    money: {
      zh: "7 天从读者激活时起算，到期自动失效；同一人再次激活会在剩余时间上顺延。",
      en: "The 7 days start when the reader activates the pass and then it expires; activating another adds to the time left.",
    },
  },
  credits: {
    title: { zh: "积分怎么用", en: "How credits work" },
    // No intro: the page header already lists what credits are for
    steps: [
      { zh: "选一个积分包并付款", en: "Pick a credit pack and pay" },
      { zh: "积分通常几秒内到账，显示在「我的积分」里", en: "Credits usually arrive within seconds and show under “Your credits”" },
      {
        zh: "到「分享码管理」开通 7 天私密访问权限，或在本页下方兑换 AI 点数（1 积分 = 1000 点）",
        en: "Open 7-day private passes in “Access codes”, or swap for AI points below (1 credit = 1,000 points)",
      },
    ],
    money: {
      zh: "自用免费，私密分享与 AI 额度按需使用。[[每开通一人 7 天私密访问权限用 {7day} 积分。]]积分永不过期。",
      en: "Free for your own trips; credits are for private sharing and AI, as you need them. [[Each 7-day private pass uses {7day} {7day.unit}. ]]Credits never expire.",
    },
  },
};

const storageKey = (page: GuidePage) => `planpingo:page-guide:${page}`;

type CodeCosts = Record<PassType, number>;

/**
 * Fills code costs into guide copy. Costs live only on the backend (GET /api/credits/packs):
 * "{type}" is the credits one code of that type uses, "{type.unit}" the matching "credit(s)", and a
 * "[[...]]" part is dropped while the costs are unknown, so no number is ever made up here.
 */
function fillCosts(text: string, costs: CodeCosts | null): string {
  if (!costs) return text.replace(/\[\[[^\]]*\]\]/g, "");
  return text
    .replace(/\[\[|\]\]/g, "")
    // A backend from before the 7-day pass sends no "7day" cost; 1 credit is what it replaced
    .replace(/\{(7day|1day|permanent|creator_month)(\.unit)?\}/g, (_, type: PassType, unit?: string) => {
      const cost = costs[type] ?? 1;
      return unit ? (cost === 1 ? "credit" : "credits") : String(cost);
    });
}

// One request per page load, shared by every guide on the page
let costsRequest: Promise<CodeCosts | null> | null = null;
function loadCodeCosts(): Promise<CodeCosts | null> {
  costsRequest ??= http
    .get<{ data?: CreditStore }>("/api/credits/packs", { requiresAuth: false })
    .then((res) => res?.data?.codeCosts ?? null)
    .catch(() => {
      costsRequest = null;
      return null;
    });
  return costsRequest;
}

interface PageGuideProps {
  page: GuidePage;
  className?: string;
  /** Which steps the user has already done, in step order; shown as ticks */
  progress?: boolean[];
  /** Start as a one-line checklist instead of the full walkthrough, e.g. once the user has made a route */
  compact?: boolean;
}

/** First-visit walkthrough for pages people may open without seeing the home page; dismissal is kept per page */
export function PageGuide({ page, className, progress, compact = false }: PageGuideProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [costs, setCosts] = useState<CodeCosts | null>(null);
  const pick = (copy: Copy) => fillCosts(isZh ? copy.zh : copy.en, costs);
  // Start hidden so the card does not flash before localStorage is read
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      setOpen(window.localStorage.getItem(storageKey(page)) !== "1");
    } catch {
      setOpen(true);
    }
    setReady(true);
  }, [page]);

  useEffect(() => {
    let cancelled = false;
    loadCodeCosts().then((loaded) => {
      if (!cancelled && loaded) setCosts(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const close = () => {
    setOpen(false);
    setExpanded(false);
    try {
      window.localStorage.setItem(storageKey(page), "1");
    } catch {}
  };

  const reopen = () => {
    setOpen(true);
    setExpanded(true);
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
          "j-btn j-btn-ghost j-btn-sm min-h-[44px] text-mint-deep",
          className
        )}
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
        {isZh ? "这页怎么用？" : "How does this page work?"}
      </button>
    );
  }

  const content = CONTENT[page];
  const isDone = (i: number) => Boolean(progress?.[i]);
  const doneCount = content.steps.filter((_, i) => isDone(i)).length;

  // One line of progress, so a returning creator sees their routes first
  if (compact && !expanded) {
    return (
      <section
        aria-labelledby={`page-guide-${page}`}
        className={cn(
          "j-paper relative flex flex-wrap items-center gap-x-4 gap-y-2 bg-paper-warm py-2 pl-4 pr-12 shadow-card",
          className
        )}
      >
        <Washi pattern="stripe" className="-left-3 -top-3 w-16 -rotate-[30deg] scale-75" />
        <h2 id={`page-guide-${page}`} className="text-sm font-bold text-ink">
          {isZh ? "完成 " : ""}
          <span className="font-round text-base font-semibold tabular-nums">
            {isZh ? `${doneCount}/${content.steps.length}` : `${doneCount} of ${content.steps.length}`}
          </span>
          {isZh ? "" : " done"}
        </h2>
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {content.steps.map((step, i) => (
            <li
              key={i}
              className={cn("inline-flex items-center gap-1.5 text-sm", isDone(i) ? "text-ink-muted" : "text-ink font-medium")}
            >
              <StepMark index={i} done={isDone(i)} small />
              {pick(step.short || step)}
              {isDone(i) && <span className="sr-only">{isZh ? "（已完成）" : "(done)"}</span>}
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="j-btn j-btn-ghost j-btn-sm min-h-[44px] px-2 text-mint-deep"
        >
          {isZh ? "查看说明" : "Show guide"}
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        </button>
        <CloseButton onClick={close} isZh={isZh} />
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`page-guide-${page}`}
      className={cn("j-paper relative bg-paper-warm px-4 pb-4 pt-6 sm:px-6 sm:pb-5 sm:pt-7 shadow-card sm:-rotate-[0.3deg]", className)}
    >
      <Washi pattern="stripe" className="-top-4 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
      <CloseButton onClick={close} isZh={isZh} />

      <div className="pr-10">
        <h2 id={`page-guide-${page}`} className="font-display text-xl sm:text-2xl text-ink">
          {pick(content.title)}
        </h2>
        {content.intro && <p className="mt-1 text-sm text-ink-soft leading-relaxed">{pick(content.intro)}</p>}
      </div>

      <ol className="mt-4 space-y-2.5">
        {content.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <StepMark index={i} done={isDone(i)} />
            <p className={cn("text-sm leading-relaxed", isDone(i) ? "text-ink-muted" : "text-ink")}>
              {pick(step)}
              {isDone(i) && <span className="sr-only">{isZh ? "（已完成）" : "(done)"}</span>}
            </p>
          </li>
        ))}
      </ol>

      <p className="mt-4 text-sm text-ink leading-relaxed">
        <span className="j-mark">{pick(content.money)}</span>
      </p>

      <nav aria-label={isZh ? "创作者相关页面" : "Creator pages"} className="mt-4">
        <ol className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-1">
          {FLOW.map((item, i) => {
            const isHere = item.page === page;
            const inner = (
              <>
                <span className={isHere ? "text-peach-deep" : "text-ink-muted"}>{item.icon}</span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold">{pick(item.name)}</span>
                  <span className="block text-xs text-ink-soft">{pick(item.role)}</span>
                </span>
              </>
            );
            return (
              <li key={item.page} className="flex items-center gap-1 sm:flex-1">
                {isHere ? (
                  <span
                    aria-current="page"
                    className="flex min-h-[44px] flex-1 items-center gap-2 rounded-card border-2 border-ink bg-paper px-3 py-2 text-ink"
                  >
                    {inner}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="flex min-h-[44px] flex-1 items-center gap-2 rounded-card border-[1.5px] border-dashed border-ink/45 bg-paper px-3 py-2 text-ink hover:border-solid hover:border-ink hover:bg-butter/20 transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-sky-deep"
                  >
                    {inner}
                  </Link>
                )}
                {i < FLOW.length - 1 && (
                  <ChevronRight className="hidden sm:block w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-4 flex justify-end gap-2">
        {compact && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-expanded={true}
            className="j-btn j-btn-ghost"
          >
            {isZh ? "收起" : "Collapse"}
          </button>
        )}
        <button
          type="button"
          onClick={close}
          className="j-btn j-btn-paper"
        >
          {isZh ? "知道了" : "Got it"}
        </button>
      </div>
    </section>
  );
}

function StepMark({ index, done, small = false }: { index: number; done: boolean; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border-[1.5px] font-round text-xs font-semibold tabular-nums",
        small ? "h-5 w-5" : "mt-0.5 h-6 w-6",
        done ? "border-mint-deep bg-mint-deep text-paper" : "border-ink bg-paper text-ink"
      )}
    >
      {done ? <Check className={small ? "w-3 h-3" : "w-3.5 h-3.5"} strokeWidth={3} /> : index + 1}
    </span>
  );
}

function CloseButton({ onClick, isZh }: { onClick: () => void; isZh: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isZh ? "关闭说明" : "Close guide"}
      className="absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-butter/25 hover:text-ink transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep"
    >
      <X className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
