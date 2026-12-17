"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { isHomeRequested } from "@/lib/appLoading";
import { getRedeemEntryHref } from "@/lib/redeem";
import { BRAND_HEX } from "@/lib/dayColors";
import { formatPrice, type CreditPack, type CreditStore } from "@/lib/credits";
import { getCodeTypeName, type PassType } from "@/lib/access";
import { PASS_TYPES, PASS_TYPE_ICONS } from "@/lib/passTypeIcons";
import { startLogin } from "@/lib/startLogin";
import { useToggleFavorite } from "@/lib/useToggleFavorite";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import { RouteCard, isRouteLocked, type RouteCardData } from "@/components/RouteCard";
import { RoutePreviewDialog } from "@/components/RoutePreviewDialog";
import { Wordmark } from "@/components/Wordmark";
import { ArrowRight, Camera, Check, Compass, Eye, KeyRound, Navigation, Sparkles, UserCheck } from "lucide-react";

// ─── Hero demo: one route on a sketched map ───────────────────────────────────
interface DemoCity {
  id: string;
  nameZh: string;
  nameEn: string;
  modeZh: string;
  modeEn: string;
  statsZh: string;
  statsEn: string;
  navHintZh: string;
  navHintEn: string;
  pathD: string;
  stops: Array<{ x: number; y: number; labelZh: string; labelEn: string; tagZh: string; tagEn: string }>;
}

const DEMO_CITIES: DemoCity[] = [
  {
    id: "chengdu",
    nameZh: "成都",
    nameEn: "Chengdu",
    modeZh: "地铁 + 步行",
    modeEn: "Metro + walk",
    statsZh: "4 站 · 18.6 km · 52 分钟",
    statsEn: "4 stops · 18.6 km · 52 min",
    navHintZh: "地铁 3 号线 · 熊猫大道站 A 口出",
    navHintEn: "Metro Line 3 · Panda Ave Exit A",
    pathD: "M 72 212 C 115 170, 140 140, 178 128 S 250 122, 276 92 S 332 56, 368 68",
    stops: [
      { x: 72, y: 212, labelZh: "大熊猫基地", labelEn: "Panda Base", tagZh: "07:30 开园", tagEn: "Opens 07:30" },
      { x: 178, y: 128, labelZh: "宽窄巷子", labelEn: "Kuanzhai Alley", tagZh: "午餐小吃", tagEn: "Street food" },
      { x: 276, y: 92, labelZh: "人民公园", labelEn: "People's Park", tagZh: "鹤鸣茶社", tagEn: "Tea house" },
      { x: 368, y: 68, labelZh: "锦里夜景", labelEn: "Jinli at night", tagZh: "红灯笼机位", tagEn: "Night view" },
    ],
  },
  {
    id: "la",
    nameZh: "洛杉矶",
    nameEn: "Los Angeles",
    modeZh: "沿海自驾",
    modeEn: "Coastal drive",
    statsZh: "4 站 · 46.2 km · 1 小时 15 分",
    statsEn: "4 stops · 46.2 km · 1h 15m",
    navHintZh: "沿 Pacific Coast Hwy 南行 4.2 公里",
    navHintEn: "Head south on Pacific Coast Hwy for 4.2 km",
    pathD: "M 68 168 C 102 205, 152 206, 198 166 S 265 90, 304 98 S 355 72, 376 52",
    stops: [
      { x: 68, y: 168, labelZh: "圣莫尼卡码头", labelEn: "Santa Monica", tagZh: "66 号公路终点", tagEn: "Route 66 end" },
      { x: 198, y: 166, labelZh: "赫莫萨海滩", labelEn: "Hermosa Beach", tagZh: "日落", tagEn: "Sunset" },
      { x: 304, y: 98, labelZh: "布洛德美术馆", labelEn: "The Broad", tagZh: "提前预约", tagEn: "Book ahead" },
      { x: 376, y: 52, labelZh: "格里菲斯天文台", labelEn: "Griffith Obs.", tagZh: "18:30 占机位", tagEn: "Sunset 18:30" },
    ],
  },
  {
    id: "tokyo",
    nameZh: "东京",
    nameEn: "Tokyo",
    modeZh: "地铁",
    modeEn: "Metro",
    statsZh: "4 站 · 21.4 km · 48 分钟",
    statsEn: "4 stops · 21.4 km · 48 min",
    navHintZh: "银座线到涩谷 · 出站步行 180 米",
    navHintEn: "Ginza Line to Shibuya · 180 m walk",
    pathD: "M 358 64 C 318 98, 286 134, 244 142 S 164 128, 126 158 S 88 208, 72 202",
    stops: [
      { x: 358, y: 64, labelZh: "浅草寺", labelEn: "Senso-ji", tagZh: "清晨避人流", tagEn: "Go early" },
      { x: 244, y: 142, labelZh: "银座", labelEn: "Ginza", tagZh: "咖啡与买手店", tagEn: "Shopping" },
      { x: 126, y: 158, labelZh: "东京塔", labelEn: "Tokyo Tower", tagZh: "芝公园机位", tagEn: "Photo spot" },
      { x: 72, y: 202, labelZh: "涩谷 SKY", labelEn: "Shibuya SKY", tagZh: "日落票要抢", tagEn: "Sunset deck" },
    ],
  },
];

function RouteDemo({ isZh }: { isZh: boolean }) {
  const [cityIdx, setCityIdx] = useState(0);
  const [stopIdx, setStopIdx] = useState(0);
  // Once the visitor picks a stop, the demo stops moving on its own
  const [userPicked, setUserPicked] = useState(false);
  // Hold still while the pointer or keyboard focus is on the demo, so nothing moves under it
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const paused = hovered || focused;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || userPicked || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) timer = setInterval(() => setStopIdx((prev) => (prev + 1) % 4), 3200);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, [cityIdx, userPicked, paused]);

  const city = DEMO_CITIES[cityIdx];
  const stop = city.stops[stopIdx] || city.stops[0];
  const pick = (i: number) => {
    setUserPicked(true);
    setStopIdx(i);
  };

  return (
    <div
      ref={rootRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className="w-full max-w-[540px] mx-auto rounded-3xl bg-white text-gray-900 overflow-hidden shadow-lg"
    >
      {/* City switcher */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-gray-100">
        <div className="flex items-center gap-1" role="group" aria-label={isZh ? "示例城市" : "Sample cities"}>
          {DEMO_CITIES.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={idx === cityIdx}
              onClick={() => {
                setCityIdx(idx);
                setStopIdx(0);
              }}
              className={cn(
                "h-11 sm:h-9 px-3 rounded-xl text-sm font-semibold transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
                idx === cityIdx ? "bg-brand-50 text-brand-700" : "text-gray-500 hover:text-gray-900 hover:bg-gray-50"
              )}
            >
              {isZh ? c.nameZh : c.nameEn}
            </button>
          ))}
        </div>
        <span className="text-xs text-gray-500 pr-1">{isZh ? city.modeZh : city.modeEn}</span>
      </div>

      {/* Sketched map */}
      <div className="relative h-[240px] sm:h-[270px] bg-[#F3F6F9] select-none">
        <svg viewBox="0 0 440 250" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
          <g stroke="#DDE3EA" strokeWidth="6" fill="none" strokeLinecap="round">
            <path d="M 20 70 L 420 110" />
            <path d="M 10 160 L 430 140" />
            <path d="M 110 10 L 145 245" />
            <path d="M 245 5 L 220 245" />
            <path d="M 340 10 L 365 245" />
          </g>
          {/* Each city's route is drawn on like a pen line, then the stops are pressed in where it passes (keyed: a new city draws again) */}
          <path key={`${city.id}-casing`} d={city.pathD} pathLength={1} fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" className="animate-route-draw" />
          <path key={`${city.id}-line`} d={city.pathD} pathLength={1} fill="none" stroke={BRAND_HEX} strokeWidth="5" strokeLinecap="round" className="animate-route-draw" />
          <path
            key={`${city.id}-dash`}
            d={city.pathD}
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
            className="animate-route-draw-then-dash"
          />
          {city.stops.map((s, i) => {
            const selected = i === stopIdx;
            const label = isZh ? s.labelZh : s.labelEn;
            return (
              <g
                key={`${city.id}-${s.labelEn}`}
                // Pressed in as the line reaches it
                style={{ animationDelay: `${180 + i * 170}ms` }}
                role="button"
                tabIndex={0}
                aria-label={isZh ? `第 ${i + 1} 站：${label}` : `Stop ${i + 1}: ${label}`}
                aria-pressed={selected}
                className="group cursor-pointer outline-none animate-stop-press"
                onClick={() => pick(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    pick(i);
                  }
                }}
              >
                {/* Hit area: 54 units is about 44px on a 390px-wide phone */}
                <circle cx={s.x} cy={s.y} r="27" fill="transparent" />
                {/* Keyboard focus ring, 2px road-sign blue */}
                <circle
                  cx={s.x}
                  cy={s.y}
                  r="17"
                  fill="none"
                  stroke={BRAND_HEX}
                  strokeWidth="2"
                  className="opacity-0 group-focus-visible:opacity-100"
                />
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={selected ? 12 : 10}
                  fill={selected ? BRAND_HEX : "#ffffff"}
                  stroke={BRAND_HEX}
                  strokeWidth="2.5"
                />
                <text
                  x={s.x}
                  y={s.y + 4}
                  textAnchor="middle"
                  fill={selected ? "#ffffff" : BRAND_HEX}
                  fontSize="11"
                  fontWeight="700"
                >
                  {i + 1}
                </text>
                {/* Larger on phones, where the map is drawn at about 80% scale */}
                <text
                  x={s.x}
                  y={s.y - 19}
                  textAnchor="middle"
                  fill="#111827"
                  fontSize="11"
                  className="text-[14px] sm:text-[11px]"
                  fontWeight={selected ? 700 : 500}
                  stroke="#F3F6F9"
                  strokeWidth="4"
                  paintOrder="stroke"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected stop, as it reads on a phone */}
      <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
              {stopIdx + 1}
            </span>
            <span className="text-sm font-bold truncate">{isZh ? stop.labelZh : stop.labelEn}</span>
            <span className="text-xs text-gray-500 flex-shrink-0">{isZh ? stop.tagZh : stop.tagEn}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-600 min-w-0">
            <Navigation className="w-3.5 h-3.5 text-brand-600 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{isZh ? city.navHintZh : city.navHintEn}</span>
          </p>
        </div>
        <span className="text-xs text-gray-500 tabular-nums flex-shrink-0 hidden sm:block">
          {isZh ? city.statsZh : city.statsEn}
        </span>
      </div>
    </div>
  );
}

// ─── Homepage ─────────────────────────────────────────────────────────────────

/** Price of one code in the visitor's currency, as a range over the credit packs */
function codePriceRange(cost: number, packs: CreditPack[], isZh: boolean): string | null {
  if (packs.length === 0) return null;
  const units = packs.map((p) => (isZh ? p.priceCny : p.priceUsd) / p.credits);
  const lo = Math.min(...units) * cost;
  const hi = Math.max(...units) * cost;
  const fmt = (v: number) => (isZh ? (v < 10 ? v.toFixed(1) : String(Math.round(v))) : v.toFixed(2));
  if (fmt(lo) === fmt(hi)) return isZh ? `约 ¥${fmt(lo)}` : `About $${fmt(lo)}`;
  return isZh ? `约 ¥${fmt(lo)}–${fmt(hi)}` : `About $${fmt(lo)}–${fmt(hi)}`;
}

// 2px road-sign blue focus rings; the dark hero needs its own offset colour
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2";
const FOCUS_RING_ON_NIGHT = `${FOCUS_RING} focus-visible:ring-offset-[#070812]`;

const START_ROUTE_PATH = "/createTravelPlan?ai=true";

const getStartRouteHref = (prompt?: string) => {
  const q = prompt?.trim();
  return q ? `${START_ROUTE_PATH}&prompt=${encodeURIComponent(q)}` : START_ROUTE_PATH;
};

export default function Home() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, loginWithRedirect, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [quickPrompt, setQuickPrompt] = useState("");
  const [store, setStore] = useState<CreditStore | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [routes, setRoutes] = useState<RouteCardData[] | null>(null);
  const [previewRoute, setPreviewRoute] = useState<RouteCardData | null>(null);
  const signedOut = !authLoading && !isAuthenticated;

  // Logged-in users default to My routes (/packets) unless explicitly visiting /?home=1
  useEffect(() => {
    if (authLoading || !isAuthenticated || typeof window === "undefined") return;
    // AuthProvider is already leaving for the page that started the login
    if (window.location.pathname !== "/") return;
    if (!isHomeRequested()) router.replace("/packets");
  }, [authLoading, isAuthenticated, router]);

  // Real code costs and pack prices, so this page never drifts from the credits page
  useEffect(() => {
    let cancelled = false;
    http
      .get<{ data: CreditStore }>("/api/credits/packs", { requiresAuth: false })
      .then((res) => !cancelled && setStore(res.data))
      .catch((err) => {
        console.error("Failed to load credit packs:", err);
        if (!cancelled) setStoreFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A few real, free public routes from Routes (the same public list, free ones only)
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    const load = async () => {
      if (isAuthenticated && !useAuthStore.getState().token) {
        try {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        } catch {
          // fine: the list is public
        }
      }
      try {
        const res = await http.get<{ data?: RouteCardData[] }>("/api/marketplace?price=free&sort=popular", {
          requiresAuth: false,
          optionalAuth: true,
        });
        const free = (Array.isArray(res?.data) ? res.data : []).filter((r) => !r.isCodeGated).slice(0, 3);
        if (!cancelled) setRoutes(free);
      } catch (err) {
        console.error("Failed to load featured routes:", err);
        if (!cancelled) setRoutes([]);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, getAccessTokenSilently]);

  const handleToggleFavorite = useToggleFavorite(
    useCallback((routeId: number, next: { isFavorited: boolean; favoritesCount: number }) => {
      setRoutes((list) => list && list.map((r) => (r.id === routeId ? { ...r, ...next } : r)));
    }, [])
  );

  // Signed-out visitors go straight to sign-in and come back to the editor with what they typed
  const startRoute = (prompt?: string) => {
    const target = getStartRouteHref(prompt);
    if (signedOut) {
      startLogin(loginWithRedirect, { returnTo: target, language });
      return;
    }
    router.push(target);
  };

  /** The one primary action of the page; a real link, so it also opens in a new tab */
  const startRouteButton = (className?: string) => (
    <Button asChild size="lg" className={cn("h-12 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6", className)}>
      <Link
        href={START_ROUTE_PATH}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          startRoute();
        }}
      >
        {isZh ? "开始做路线" : "Start a route"}
        <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
      </Link>
    </Button>
  );

  const presetChips = isZh
    ? [
        { label: "成都 3 日美食", prompt: "帮我规划一个成都3日美食慢游行程" },
        { label: "洛杉矶 5 日自驾", prompt: "帮我规划一个美国洛杉矶5日自驾攻略" },
        { label: "东京 4 日经典", prompt: "帮我规划一个日本东京经典4日游" },
      ]
    : [
        { label: "Tokyo in 4 days", prompt: "Plan a 4-day classic Tokyo trip" },
        { label: "LA road trip", prompt: "Plan a 5-day Los Angeles road trip" },
        { label: "Paris art & cafés", prompt: "Plan a 3-day Paris art & cafe trip" },
      ];

  const creatorSteps = isZh
    ? [
        {
          title: "做一条你最拿手的路线",
          desc: "把去过、玩得最好的地方标到地图上，配照片、门票、交通和避坑提醒。AI 可以先起个草稿，你再改。",
        },
        {
          title: "设成「凭码解锁」，生成分享码",
          desc: "没有码的人只能看到简介和评价，看不到具体地点。在「分享码管理」用积分生成分享码，如 PPG-8K4M-9X2P。",
        },
        {
          title: "价格你定，在自己的渠道卖",
          desc: "把码放到小红书、闲鱼、微信或粉丝群里卖，钱直接到你手里。PlanPinGo 不经手收款，也不抽成。",
        },
        {
          title: "读者兑换后跟着走",
          desc: "读者登录后点「兑换分享码」，输入你给的码，就能看到完整地图并跟着导航走。每个码只能用一次。",
        },
      ]
    : [
        {
          title: "Make the route you know best",
          desc: "Put the places you love on a map with photos, tickets, how to get there and what to avoid. AI can draft it first.",
        },
        {
          title: "Make it code-gated and create codes",
          desc: "People without a code only see the summary and reviews. Create codes like PPG-8K4M-9X2P with credits in Access codes.",
        },
        {
          title: "Set your price, sell where your readers are",
          desc: "Sell codes in your own shop, newsletter or group chat. The money goes straight to you; PlanPinGo never handles it and takes no cut.",
        },
        {
          title: "Readers redeem and follow along",
          desc: "Readers sign in, tap “Redeem a code” and enter yours to open the full map with navigation. Each code works once.",
        },
      ];

  const codeTypeCopy: Record<PassType, { name: string; desc: string }> = {
    "1day": {
      name: getCodeTypeName("1day", isZh),
      desc: isZh ? "读者兑换后 24 小时内可看这条路线" : "Readers can view the route for 24 hours",
    },
    permanent: {
      name: getCodeTypeName("permanent", isZh),
      desc: isZh ? "读者一直可看，还能保存一份副本" : "Readers keep access and can save a copy",
    },
    creator_month: {
      name: getCodeTypeName("creator_month", isZh),
      desc: isZh ? "30 天内可看你的全部公开路线，只能看不能保存" : "All your public routes for 30 days, view only",
    },
  };

  const features = [
    {
      icon: Sparkles,
      title: isZh ? "一句话或一张截图，AI 排好每天怎么走" : "A sentence or a screenshot becomes a day-by-day plan",
      desc: isZh
        ? "说「成都 3 天吃吃喝喝」，或贴一张攻略截图，地点自动标上地图，按顺路排好；国内用国内地图，海外也能找到。每天 3 次免费 AI 对话。"
        : "Say “3 food days in Chengdu” or paste a guide screenshot: places land on the map in a sensible order, in China or abroad. 3 free AI chats a day.",
    },
    {
      icon: Compass,
      title: isZh ? "手机上跟着导航走" : "Navigation right on your phone",
      desc: isZh
        ? "打开网页就能用，地图跟着你转，语音提醒哪里转弯、哪站下车，不用另装 App。"
        : "Works in the browser: the map turns with you and a voice says where to turn and which stop to get off. No app to install.",
    },
    {
      icon: Camera,
      title: isZh ? "每个地点都是一张小攻略" : "Every stop is a mini guide",
      desc: isZh
        ? "照片、门票、怎么去、避坑提醒都写在站点上；路上看到好地方，点「快捷标记」就记下位置。"
        : "Photos, tickets, how to get there and what to avoid live on each stop. Spot something good on the way? Pin it where you stand.",
    },
    {
      icon: UserCheck,
      title: isZh ? "读者从你的主页找到你" : "Readers find you through your page",
      desc: isZh
        ? "每位创作者都有公开主页，免费路线和凭码路线分开放；可以输入用户名直接授权给熟人，也能看到每条路线的浏览数。"
        : "Every creator gets a public page with free and code-gated routes apart. Grant access to someone by username and see how many people view each route.",
    },
  ];

  const textLinkOnNight = cn(
    "font-semibold text-white underline underline-offset-4 hover:text-brand-200 rounded-sm",
    FOCUS_RING_ON_NIGHT
  );
  const footerLink = cn("inline-flex items-center min-h-11 sm:min-h-0 hover:text-brand-700 rounded-sm", FOCUS_RING);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-white font-poppins">
      {/* ── 1. Hero: plain night backdrop, the route demo carries the colour ── */}
      <section className="bg-[#070812] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.12] text-balance">
                {isZh ? (
                  <>
                    把你走过的路线，
                    <span className="block mt-1.5">做成能跟着走的地图</span>
                  </>
                ) : (
                  <>
                    Turn the trips you know
                    <span className="block mt-1.5">into maps people follow</span>
                  </>
                )}
              </h1>

              <p className="text-base sm:text-lg text-gray-300 leading-relaxed max-w-xl">
                {isZh
                  ? "说一句你要做哪条路线，AI 先把地点标上地图、排好每天怎么走，你再补上照片和心得。出门跟着导航走，拿手的路线还能凭码卖给读者。"
                  : "Name the route you want to make. AI pins the places and orders each day, then you add photos and tips. Follow it on your phone, and sell access to your best routes."}
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  startRoute(quickPrompt);
                }}
                className="max-w-xl"
              >
                <div className="flex items-center gap-2 bg-white rounded-2xl p-1.5 pl-4 focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2 focus-within:ring-offset-[#070812]">
                  <Sparkles className="w-4 h-4 text-brand-600 flex-shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    aria-label={isZh ? "你要做哪条路线" : "Which route do you want to make"}
                    value={quickPrompt}
                    onChange={(e) => setQuickPrompt(e.target.value)}
                    placeholder={isZh ? "比如：成都 3 日美食" : "e.g. 3 food days in Chengdu"}
                    className="flex-1 bg-transparent text-base sm:text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none py-2.5 min-w-0"
                  />
                  <Button
                    type="submit"
                    className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 h-11 flex items-center gap-1.5 flex-shrink-0"
                  >
                    {isZh ? "开始做路线" : "Start a route"}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                {presetChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => startRoute(chip.prompt)}
                    className={cn(
                      "h-11 px-4 rounded-full text-sm font-medium border border-white/20 text-gray-200 hover:bg-white/10 transition-colors",
                      FOCUS_RING_ON_NIGHT
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 text-sm text-gray-400">
                <p>
                  {isZh ? "每天 3 次免费 AI 对话。" : "3 free AI chats a day."}
                  {signedOut && (isZh ? "开始前需要先登录，你输入的内容会保留。" : " You'll sign in first; what you typed is kept.")}
                </p>
                <p>
                  {isZh ? "手里有分享码？" : "Have a code?"}{" "}
                  <Link href={getRedeemEntryHref()} className={textLinkOnNight}>
                    {isZh ? "去兑换" : "Redeem it"}
                  </Link>
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-3">
              <RouteDemo isZh={isZh} />
              <p className="text-center text-sm text-gray-400">
                {isZh ? "这是示意。" : "This is a sketch."}{" "}
                <Link href="/travelPlans" className={textLinkOnNight}>
                  {isZh ? "去精选路线看真实路线" : "See real routes"}
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. Real routes: a few free public routes, hidden when there are none ── */}
      {routes === null ? (
        <section className="py-16 sm:py-20" aria-busy="true" aria-label={isZh ? "正在加载精选路线" : "Loading routes"}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="h-9 w-64 max-w-full rounded-lg bg-gray-100" />
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn("h-72 rounded-2xl bg-gray-100 animate-pulse", i > 0 && "hidden sm:block", i > 1 && "sm:hidden lg:block")} />
              ))}
            </div>
          </div>
        </section>
      ) : (
        routes.length > 0 && (
          <section className="py-16 sm:py-20">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-8">
                <div className="max-w-2xl">
                  <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
                    {isZh ? "精选路线里的真实路线" : "Real routes from Routes"}
                  </h2>
                  <p className="text-gray-600 text-base mt-3 leading-relaxed">
                    {isZh ? "创作者免费公开的路线，点开就能看完整地图和每一站。" : "Free routes creators made public. Open one to see the full map and every stop."}
                  </p>
                </div>
                <Link
                  href="/travelPlans"
                  className={cn("inline-flex items-center min-h-11 text-sm font-semibold text-brand-700 hover:underline underline-offset-4 rounded-sm flex-shrink-0", FOCUS_RING)}
                >
                  {isZh ? "看全部精选路线" : "See all routes"}
                  <ArrowRight className="w-4 h-4 ml-1" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {routes.map((route) => (
                  <RouteCard key={route.id} route={route} onToggleFavorite={handleToggleFavorite} onPreview={setPreviewRoute} />
                ))}
              </div>
            </div>
          </section>
        )
      )}

      {/* ── 3. For creators ── */}
      <section className="py-16 sm:py-24 border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
              {isZh ? "会玩的人，把路线卖给读者" : "Know a place well? Sell the route"}
            </h2>
            <p className="text-gray-600 text-base mt-3 leading-relaxed">
              {isZh
                ? "旅行博主、攻略作者、本地向导，或者只是比别人更会玩的你：把路线做成地图，读者买你的分享码解锁。"
                : "Travel bloggers, guide writers, local hosts, or anyone who knows a place: make the route a map and readers buy your code to open it."}
            </p>
          </div>

          {/* The four steps are drawn as stops on one route */}
          <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {creatorSteps.map((item, idx) => {
              const isLast = idx === creatorSteps.length - 1;
              return (
                <li key={item.title} className="relative flex gap-4 lg:block">
                  {!isLast && (
                    <>
                      <span
                        aria-hidden="true"
                        className="sm:hidden absolute left-5 top-12 -bottom-7 border-l-2 border-dashed border-brand-200"
                      />
                      <span
                        aria-hidden="true"
                        className="hidden lg:block absolute left-12 -right-4 top-5 border-t-2 border-dashed border-brand-200"
                      />
                    </>
                  )}
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-base font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 pt-1.5 lg:pt-5 lg:pr-4">
                    <h3 className="text-lg font-bold text-gray-900 mb-2">{item.title}</h3>
                    <p className="text-sm text-gray-600 leading-relaxed break-words">{item.desc}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-12 flex flex-col sm:flex-row sm:items-center gap-3">
            {startRouteButton()}
            {/* Stays on this page: the code management page itself needs an account */}
            <Button asChild size="lg" variant="outline" className="h-12 rounded-xl font-semibold px-6">
              <a href="#pricing">{isZh ? "看看码怎么收费" : "See what codes cost"}</a>
            </Button>
          </div>

          {/* Readers who arrived with a code */}
          <div className="mt-10 rounded-2xl border border-brand-100 bg-brand-50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-gray-700">
              {isZh
                ? "是读者，手里有创作者给的分享码？兑换后就能看到完整路线。"
                : "Got a code from a creator? Redeem it to open the full route."}
            </p>
            <Button asChild variant="outline" className="h-11 rounded-xl bg-white border-brand-200 text-brand-700 font-semibold flex-shrink-0">
              <Link href={getRedeemEntryHref()}>
                <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {isZh ? "兑换分享码" : "Redeem a code"}
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ── 4. What a route gives you: a sample page beside the list ── */}
      <section className="py-16 sm:py-24 bg-[#F8FAFC] border-y border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
          {/* Sticky on wide screens, so the sample stays beside the longer list instead of leaving a gap */}
          <div className="lg:col-span-5 lg:sticky lg:top-8">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
              {isZh ? "从想去哪，到走到哪" : "From an idea to the door"}
            </h2>
            {/* A sample stop list, the way a reader sees one day of a route; plain text, nothing to press */}
            <div className="mt-8 rounded-2xl bg-white border border-brand-100 shadow-sm overflow-hidden" aria-hidden="true">
              <p className="px-4 py-3 border-b border-gray-100 text-xs font-semibold text-gray-700">
                {isZh ? "示例 · 第 1 天 · 3 站" : "Sample · Day 1 · 3 stops"}
              </p>
              <ol className="divide-y divide-gray-100">
                {[
                  { zh: "大熊猫基地", en: "Panda Base", noteZh: "07:30 开园，早去人少", noteEn: "Opens 07:30, go early" },
                  { zh: "宽窄巷子", en: "Kuanzhai Alley", noteZh: "免门票 · 建议 2 小时", noteEn: "Free entry · about 2 hours" },
                  { zh: "人民公园", en: "People's Park", noteZh: "鹤鸣茶社喝盖碗茶", noteEn: "Tea at Heming teahouse" },
                ].map((s, i) => (
                  <li key={s.en} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-0.5 w-6 h-6 rounded-full border-2 border-brand-600 text-brand-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900">{isZh ? s.zh : s.en}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{isZh ? s.noteZh : s.noteEn}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <ul className="lg:col-span-7 divide-y divide-gray-200">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <li key={f.title} className="flex gap-4 py-6 first:pt-0 last:pb-0">
                  <Icon className="w-5 h-5 text-brand-600 flex-shrink-0 mt-1" aria-hidden="true" />
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">{f.title}</h3>
                    <p className="text-sm text-gray-600 leading-relaxed mt-1.5 max-w-prose">{f.desc}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ── 5. Pricing: free to use, credits only for codes ── */}
      <section id="pricing" className="py-16 sm:py-24 scroll-mt-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
              {isZh ? "自己用免费，卖路线才用积分" : "Free to use. Credits only to sell"}
            </h2>
            <p className="text-base text-gray-600 mt-3 leading-relaxed">
              {isZh
                ? "规划、导航和免费分享不收费；AI 对话每天 3 次免费，再多用 AI 点数。积分用来生成分享码，买一次不会过期；你卖码赚的钱，平台不抽成。"
                : "Planning, navigation and free sharing are free; you get 3 free AI chats a day, then AI points. Credits make access codes and never expire; what you earn from codes is all yours."}
            </p>
          </div>

          {/* Equal heights: the free card no longer leaves a gap beside the longer code card */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-3xl border border-gray-200 bg-white p-6 sm:p-8">
              <p className="text-sm font-bold text-gray-900">{isZh ? "自己规划和分享" : "Plan and share"}</p>
              <p className="text-3xl font-extrabold text-gray-900 mt-3">{isZh ? "免费" : "Free"}</p>
              <ul className="mt-6 space-y-3 text-sm text-gray-600">
                {(isZh
                  ? ["每天 3 次免费 AI 对话，再多用 AI 点数（1 积分 = 1000 点）", "手机上跟着导航走", "路线可以只自己看、链接分享或免费公开"]
                  : ["3 free AI chats a day, then AI points (1 credit = 1,000 points)", "Follow navigation on your phone", "Keep routes private, share a link or make them public"]
                ).map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-brand-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-2 rounded-3xl border border-brand-200 bg-white p-6 sm:p-8">
              <p className="text-sm font-bold text-gray-900">{isZh ? "卖路线：每个码花多少积分" : "Selling: credits per code"}</p>
              <ul className="mt-4 divide-y divide-gray-100">
                {PASS_TYPES.map((type) => {
                  const Icon = PASS_TYPE_ICONS[type];
                  const copy = codeTypeCopy[type];
                  const cost = store?.codeCosts[type];
                  const price = store && cost != null ? codePriceRange(cost, store.packs, isZh) : null;
                  return (
                    <li key={type} className="py-3 flex items-start gap-3">
                      <Icon className="w-4 h-4 text-brand-600 flex-shrink-0 mt-1" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900">{copy.name}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{copy.desc}</p>
                      </div>
                      {cost != null ? (
                        <div className="text-right flex-shrink-0">
                          <p className="text-sm font-bold text-gray-900 tabular-nums whitespace-nowrap">
                            {isZh ? `${cost} 积分` : `${cost} ${cost === 1 ? "credit" : "credits"}`}
                          </p>
                          {price && <p className="text-xs text-gray-500 tabular-nums whitespace-nowrap mt-0.5">{price}</p>}
                        </div>
                      ) : (
                        !storeFailed && (
                          <div className="flex-shrink-0 space-y-1.5 pt-1" aria-hidden="true">
                            <div className="h-3.5 w-14 ml-auto rounded bg-gray-100 animate-pulse" />
                            <div className="h-3 w-20 rounded bg-gray-100 animate-pulse" />
                          </div>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>

              {storeFailed && (
                <p className="mt-3 text-xs text-gray-600" role="status">
                  {isZh ? "价格暂时没加载出来，可以在「购买积分」页查看。" : "Prices did not load. See them on the Credits page."}
                </p>
              )}

              {store && store.packs.length > 0 && (
                <div className="mt-5 pt-5 border-t border-gray-100">
                  <p className="text-xs text-gray-500">
                    {isZh ? "上面的约价按积分包单价折算，包越大每积分越便宜。" : "Prices above are worked out from the credit packs; bigger packs cost less per credit."}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-gray-700">{isZh ? "积分包" : "Credit packs"}</p>
                  <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700 tabular-nums">
                    {store.packs.map((pack) => (
                      <li key={pack.id}>
                        <span className="font-semibold text-gray-900">{isZh ? `${pack.credits} 积分` : `${pack.credits} credits`}</span>{" "}
                        <span className="text-gray-500">{formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, isZh)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Button asChild variant="outline" className="mt-6 h-11 rounded-xl font-semibold">
                <Link href="/credits">
                  {isZh ? "查看积分包" : "See credit packs"}
                  <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. Closing call: same words and target as the hero ── */}
      <section className="pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto rounded-3xl bg-brand-50 border border-brand-100 p-8 sm:p-12 text-center">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
            {isZh ? "现在就做你的第一条路线" : "Make your first route today"}
          </h2>
          <p className="text-base text-gray-600 mt-3 max-w-xl mx-auto leading-relaxed">
            {isZh
              ? "自己出门用它导航，发给朋友一起看，或者把拿手路线卖给读者，都从这里开始。"
              : "Get around on your own trips, share with friends, or sell your best routes. It all starts here."}
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            {startRouteButton("w-full sm:w-auto px-8")}
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto h-12 rounded-xl bg-white font-semibold px-8">
              <Link href="/travelPlans">
                <Eye className="w-4 h-4 mr-2" aria-hidden="true" />
                {isZh ? "先看看精选路线" : "Browse routes first"}
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-100 bg-[#F8FAFC] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-gray-600">
          <div className="flex items-center gap-2">
            <Wordmark className="text-base" />
            <span className="text-gray-300" aria-hidden="true">·</span>
            <span>{isZh ? "把旅行路线画在地图上" : "Your trips, on a map"}</span>
          </div>
          <nav aria-label={isZh ? "页脚" : "Footer"} className="flex flex-wrap items-center justify-center gap-x-5 sm:gap-y-2 font-medium">
            <Link href="/travelPlans" className={footerLink}>
              {isZh ? "精选路线" : "Routes"}
            </Link>
            <Link href={getRedeemEntryHref()} className={footerLink}>
              {isZh ? "兑换分享码" : "Redeem a code"}
            </Link>
            <Link href="/creator" className={footerLink}>
              {isZh ? "分享码管理" : "Access codes"}
            </Link>
            <Link href="/credits" className={footerLink}>
              {isZh ? "购买积分" : "Buy credits"}
            </Link>
            <a href="mailto:l2025y@foxmail.com" className={footerLink}>
              {isZh ? "联系我们" : "Contact"}
            </a>
          </nav>
        </div>
      </footer>

      <RoutePreviewDialog
        route={previewRoute && { ...previewRoute, isLocked: isRouteLocked(previewRoute) }}
        onClose={() => setPreviewRoute(null)}
      />
    </div>
  );
}
