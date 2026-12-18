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
    title: { zh: "我的路线怎么用", en: "How My routes works" },
    intro: {
      zh: "三步：做一条路线，选好分享方式，想卖码就生成分享码。",
      en: "Three steps: make a route, choose who can see it, and create codes if you want to sell it.",
    },
    steps: [
      {
        zh: "点「创建路线」，在地图上搜地点或点 +，按天排好站点。卡片上点「查看路线」看全貌，点铅笔图标继续编辑",
        en: "Tap “New route”, search or tap + on the map, and arrange stops by day. On a card, tap “View route” to see it all, or the pencil to keep editing",
        short: { zh: "做一条路线", en: "Make a route" },
      },
      {
        zh: "点「分享方式」选谁能看：仅自己可见、链接分享、免费公开或凭码解锁",
        en: "Tap “Sharing” to pick who can see it: only you, anyone with the link, public, or code-gated",
        short: { zh: "选分享方式", en: "Choose sharing" },
      },
      {
        zh: "想靠路线赚钱：设成「凭码解锁」，再到「分享码管理」用积分生成分享码，卖给读者",
        en: "To earn from a route: make it code-gated, then spend credits on codes in “Access codes” and sell them to readers",
        short: { zh: "设凭码解锁并生码", en: "Code-gate it, create codes" },
      },
    ],
    money: {
      zh: "分享码卖多少钱由你定，收款在站外进行，平台不抽成。",
      en: "You set the price of your codes. Payment happens off the site and the platform takes no cut.",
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
        zh: "路线码：选一条路线，生成 1 日码[[（{1day} 积分）]]或永久卡[[（{permanent} 积分）]]。生成后，这条路线会设为凭码解锁",
        en: "Route codes: pick a route and create 1-day codes[[ ({1day} {1day.unit})]] or permanent codes[[ ({permanent})]]. The route becomes code-gated",
      },
      {
        zh: "阅读订阅码[[（{creator_month} 积分）]]不用选路线：读者兑换后 30 天内能看你的全部公开路线",
        en: "Reader passes[[ ({creator_month} {creator_month.unit})]] are not tied to one route: for 30 days they open all your public routes",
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
    // No intro: the page header already lists what credits are for
    steps: [
      { zh: "选一个积分包并付款", en: "Pick a credit pack and pay" },
      { zh: "积分通常几秒内到账，显示在「我的积分」里", en: "Credits usually arrive within seconds and show under “Your credits”" },
      {
        zh: "到「分享码管理」生成分享码，或在本页下方兑换 AI 点数（1 积分 = 1000 点）",
        en: "Make codes in “Access codes”, or swap for AI points below (1 credit = 1,000 points)",
      },
    ],
    money: {
      zh: "[[1 日码 {1day} 积分，永久卡 {permanent} 积分，阅读订阅码 {creator_month} 积分。]]分享码卖给读者的钱归你，平台不抽成。",
      en: "[[A 1-day code costs {1day} {1day.unit}; a permanent code costs {permanent} and a reader pass {creator_month}. ]]Money from selling codes is yours, with no cut.",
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
    .replace(/\{(1day|permanent|creator_month)(\.unit)?\}/g, (_, type: PassType, unit?: string) =>
      unit ? (costs[type] === 1 ? "credit" : "credits") : String(costs[type])
    );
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
