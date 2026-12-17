"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { cn } from "@/lib/utils";
import { isHomeRequested } from "@/lib/appLoading";
import { getRedeemEntryHref } from "@/lib/redeem";
import { useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  ArrowRight,
  Compass,
  Globe2,
  MapPin,
  Navigation,
  Ticket,
  KeyRound,
  Smartphone,
  Volume2,
  Send,
  Camera,
  Train,
  Lock,
  Download,
  CheckCircle2,
  FileSpreadsheet,
  Zap,
} from "lucide-react";

// ─── Interactive Hero Demo Cities ─────────────────────────────────────────────
interface DemoCity {
  id: string;
  nameZh: string;
  nameEn: string;
  engineZh: string;
  engineEn: string;
  modeZh: string;
  modeEn: string;
  statsZh: string;
  statsEn: string;
  navHintZh: string;
  navHintEn: string;
  accent: string;
  accentSoft: string;
  pathD: string;
  stops: Array<{
    x: number;
    y: number;
    labelZh: string;
    labelEn: string;
    tagZh: string;
    tagEn: string;
  }>;
}

const DEMO_CITIES: DemoCity[] = [
  {
    id: "chengdu",
    nameZh: "成都",
    nameEn: "Chengdu",
    engineZh: "国内地图",
    engineEn: "China map",
    modeZh: "地铁 + 步行",
    modeEn: "Metro + Walk",
    statsZh: "4 站 · 18.6 km · 52 分钟",
    statsEn: "4 stops · 18.6 km · 52 min",
    navHintZh: "地铁 3 号线 · 熊猫大道站 A 口出",
    navHintEn: "Metro Line 3 · Panda Ave Exit A",
    accent: "#0465a0",
    accentSoft: "rgba(29,135,204,0.35)",
    pathD: "M 72 232 C 115 190, 140 160, 178 148 S 250 142, 276 112 S 332 76, 368 88",
    stops: [
      { x: 72, y: 232, labelZh: "大熊猫基地", labelEn: "Panda Base", tagZh: "07:30 开园", tagEn: "07:30 Open" },
      { x: 178, y: 148, labelZh: "宽窄巷子", labelEn: "Kuanzhai Alley", tagZh: "午餐小吃", tagEn: "Street Food" },
      { x: 276, y: 112, labelZh: "人民公园", labelEn: "People's Park", tagZh: "鹤鸣茶社", tagEn: "Tea House" },
      { x: 368, y: 88, labelZh: "锦里夜景", labelEn: "Jinli Night", tagZh: "红灯笼机位", tagEn: "Night View" },
    ],
  },
  {
    id: "la",
    nameZh: "洛杉矶",
    nameEn: "Los Angeles",
    engineZh: "海外地图",
    engineEn: "World map",
    modeZh: "沿海自驾",
    modeEn: "Coastal Drive",
    statsZh: "4 站 · 46.2 km · 1 小时 15 分",
    statsEn: "4 stops · 46.2 km · 1h 15m",
    navHintZh: "沿 Pacific Coast Hwy 南行 4.2 公里",
    navHintEn: "Head south on Pacific Coast Hwy 4.2 km",
    accent: "#0e7490",
    accentSoft: "rgba(14,116,144,0.35)",
    pathD: "M 68 188 C 102 225, 152 226, 198 186 S 265 110, 304 118 S 355 92, 376 68",
    stops: [
      { x: 68, y: 188, labelZh: "圣莫尼卡码头", labelEn: "Santa Monica", tagZh: "66号公路终点", tagEn: "Route 66 End" },
      { x: 198, y: 186, labelZh: "赫莫萨海滩", labelEn: "Hermosa Beach", tagZh: "日落爵士", tagEn: "Sunset Jazz" },
      { x: 304, y: 118, labelZh: "布洛德美术馆", labelEn: "The Broad", tagZh: "提前预约", tagEn: "Book Ahead" },
      { x: 376, y: 68, labelZh: "格里菲斯天文台", labelEn: "Griffith Obs.", tagZh: "18:30 占机位", tagEn: "18:30 Sunset" },
    ],
  },
  {
    id: "tokyo",
    nameZh: "东京",
    nameEn: "Tokyo",
    engineZh: "海外地图",
    engineEn: "World map",
    modeZh: "山手线推荐",
    modeEn: "Yamanote Line",
    statsZh: "4 站 · 21.4 km · 48 分钟",
    statsEn: "4 stops · 21.4 km · 48 min",
    navHintZh: "银座线直达涩谷 · 出口步行 180m",
    navHintEn: "Ginza Line to Shibuya · 180m walk",
    accent: "#db2777",
    accentSoft: "rgba(219,39,119,0.35)",
    pathD: "M 358 84 C 318 118, 286 154, 244 162 S 164 148, 126 178 S 88 228, 72 222",
    stops: [
      { x: 358, y: 84, labelZh: "浅草寺", labelEn: "Senso-ji", tagZh: "清晨避人流", tagEn: "Early Visit" },
      { x: 244, y: 162, labelZh: "银座", labelEn: "Ginza", tagZh: "咖啡与买手", tagEn: "Shopping" },
      { x: 126, y: 178, labelZh: "东京塔", labelEn: "Tokyo Tower", tagZh: "芝公园机位", tagEn: "Photo Spot" },
      { x: 72, y: 222, labelZh: "涩谷 SKY", labelEn: "Shibuya SKY", tagZh: "日落票必抢", tagEn: "Sunset Deck" },
    ],
  },
];

// ─── Interactive Holographic 3D Map Showcase (Hero Right) ─────────────────────
function HolographicMapShowcase({ language }: { language: "zh" | "en" }) {
  const [cityIdx, setCityIdx] = useState(0);
  const [activeStopIdx, setActiveStopIdx] = useState(1);

  const rootRef = useRef<HTMLDivElement>(null);

  // Advance the stops only while the demo is on screen
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) {
        timer = setInterval(() => setActiveStopIdx((prev) => (prev + 1) % 4), 2600);
      }
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, [cityIdx]);

  const city = DEMO_CITIES[cityIdx];
  const activeStop = city.stops[activeStopIdx] || city.stops[0];

  return (
    <div ref={rootRef} className="relative w-full max-w-[540px] mx-auto">
      <div className="relative rounded-3xl bg-[#0c0e1c] border border-white/15 overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
        {/* Top Window Bar + Interactive City Switcher */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-1.5">
            {DEMO_CITIES.map((c, idx) => {
              const active = idx === cityIdx;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCityIdx(idx);
                    setActiveStopIdx(0);
                  }}
                  className={cn(
                    "tap-area px-2.5 py-1 rounded-full text-xs font-semibold transition-all flex items-center gap-1",
                    active
                      ? "bg-white text-gray-950 shadow-sm"
                      : "text-gray-400 hover:text-white hover:bg-white/10"
                  )}
                >
                  {language === "zh" ? c.nameZh : c.nameEn}
                </button>
              );
            })}
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-400/20 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {language === "zh" ? city.engineZh : city.engineEn}
          </span>
        </div>

        {/* Interactive 3D-Perspective Vector Map Canvas */}
        <div className="relative h-[300px] sm:h-[330px] overflow-hidden select-none bg-[#090b16]">
          {/* Subtle coordinate grid */}
          <div
            className="absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px)",
              backgroundSize: "34px 34px",
              transform: "perspective(520px) rotateX(24deg) scale(1.18)",
              transformOrigin: "center 70%",
            }}
          />

          {/* Accent radial spotlight behind route */}
          <div
            className="absolute inset-0 pointer-events-none transition-all duration-700"
            style={{
              background: `radial-gradient(circle at 52% 48%, ${city.accentSoft}, transparent 62%)`,
            }}
          />

          {/* SVG Route + Pulsing Nodes */}
          <svg
            viewBox="0 0 440 290"
            className="relative z-10 w-full h-full"
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Subtle fake city roads */}
            <g stroke="rgba(148,163,184,0.12)" strokeWidth="1.2" fill="none">
              <path d="M 20 80 L 420 120" />
              <path d="M 10 175 L 430 155" />
              <path d="M 40 250 L 410 215" />
              <path d="M 110 20 L 145 280" />
              <path d="M 245 15 L 220 285" />
              <path d="M 340 20 L 365 275" />
            </g>

            <path
              d={city.pathD}
              fill="none"
              stroke={city.accent}
              strokeWidth="5"
              strokeLinecap="round"
            />

            {/* Moving dashes show travel direction */}
            <path
              d={city.pathD}
              fill="none"
              stroke="#ffffff"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.85"
              className="animate-route-dash"
            />

            {/* Interactive Numbered Stops */}
            {city.stops.map((stop, i) => {
              const isSelected = i === activeStopIdx;
              return (
                <g
                  key={stop.labelEn}
                  className="cursor-pointer"
                  onClick={() => setActiveStopIdx(i)}
                >
                  {isSelected && (
                    <circle
                      cx={stop.x}
                      cy={stop.y}
                      r="20"
                      fill={city.accent}
                      opacity="0.22"
                      className="animate-ping"
                      style={{ transformOrigin: `${stop.x}px ${stop.y}px` }}
                    />
                  )}
                  <circle
                    cx={stop.x}
                    cy={stop.y}
                    r={isSelected ? "12" : "9.5"}
                    fill={isSelected ? city.accent : "#11162a"}
                    stroke="#ffffff"
                    strokeWidth={isSelected ? "2.5" : "2"}
                  />
                  <text
                    x={stop.x}
                    y={stop.y + 3.8}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {i + 1}
                  </text>
                  {/* Floating pill label */}
                  <g transform={`translate(${stop.x}, ${stop.y - 22})`}>
                    <rect
                      x="-44"
                      y="-11"
                      width="88"
                      height="19"
                      rx="9.5"
                      fill={isSelected ? "rgba(255,255,255,0.96)" : "rgba(15,23,42,0.88)"}
                      stroke={isSelected ? city.accent : "rgba(255,255,255,0.16)"}
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y="2"
                      textAnchor="middle"
                      fill={isSelected ? "#0f172a" : "#e2e8f0"}
                      fontSize="9.5"
                      fontWeight="600"
                    >
                      {language === "zh" ? stop.labelZh : stop.labelEn}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          {/* Top-left Live 3D Navigation HUD Pill */}
          <div className="absolute top-3 left-3 right-3 sm:right-auto z-20 flex items-center gap-2.5 bg-gray-950/85 backdrop-blur-md border border-white/15 rounded-2xl px-3 py-2 shadow-xl max-w-[300px]">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-white shadow-inner"
              style={{ backgroundColor: city.accent }}
            >
              <Navigation className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
                <span>{language === "zh" ? "跟着导航走" : "Navigating"}</span>
                <span>·</span>
                <span className="text-emerald-400">{language === "zh" ? city.modeZh : city.modeEn}</span>
              </div>
              <p className="text-xs font-semibold text-white truncate">
                {language === "zh" ? city.navHintZh : city.navHintEn}
              </p>
            </div>
          </div>

          {/* Bottom-right Active Spot Composite Card Preview */}
          <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-3 bg-white/[0.08] backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="text-[11px] font-bold text-white px-1.5 py-0.5 rounded-md"
                  style={{ backgroundColor: city.accent }}
                >
                  #{activeStopIdx + 1}
                </span>
                <span className="text-xs font-bold text-white truncate">
                  {language === "zh" ? activeStop.labelZh : activeStop.labelEn}
                </span>
                <span className="text-[11px] text-amber-300 bg-amber-400/15 border border-amber-300/20 px-1.5 py-0.5 rounded-full flex-shrink-0">
                  {language === "zh" ? activeStop.tagZh : activeStop.tagEn}
                </span>
              </div>
              <p className="text-[11px] text-gray-300 mt-1">
                {language === "zh" ? city.statsZh : city.statsEn}
              </p>
            </div>
            <Link
              href={`/createTravelPlan?ai=true&prompt=${encodeURIComponent(
                language === "zh"
                  ? `帮我规划一个${city.nameZh}经典3日游`
                  : `Plan a classic 3-day trip to ${city.nameEn}`
              )}`}
              className="flex-shrink-0 px-3 py-1.5 rounded-xl bg-white text-gray-950 text-xs font-bold hover:bg-brand-50 transition-colors flex items-center gap-1"
            >
              {language === "zh" ? "同款" : "Try"}
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Spotlight Bento Card with Mouse Radial Glow ──────────────────────────────
function SpotlightCard({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  // The pointer position goes straight to CSS, so moving the mouse never re-renders the card
  return (
    <div
      onMouseMove={(e) => {
        const card = e.currentTarget;
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
        card.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
      }}
      className={cn(
        "group/spot relative rounded-3xl bg-[#0d1021] border border-white/10 overflow-hidden transition-colors duration-300 hover:border-brand-400/40",
        className
      )}
    >
      <div
        className="pointer-events-none absolute -inset-px opacity-0 group-hover/spot:opacity-100 transition-opacity duration-300"
        style={{
          background:
            "radial-gradient(360px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(29,135,204,0.18), transparent 65%)",
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

// ─── Main Homepage (100% Pure 1st-Party SaaS Tool + Code-Gated Sharing) ───────
export default function Home() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [quickPrompt, setQuickPrompt] = useState("");
  const [redeemInput, setRedeemInput] = useState("");

  // Logged-in users default to My Travel Plans (/packets) unless explicitly visiting /?home=1
  useEffect(() => {
    if (authLoading || !isAuthenticated || typeof window === "undefined") return;
    // AuthProvider is already leaving for the page that started the login
    if (window.location.pathname !== "/") return;
    if (!isHomeRequested()) {
      router.replace("/packets");
    }
  }, [authLoading, isAuthenticated, router]);

  const handleQuickStart = (promptText?: string) => {
    const q = (promptText ?? quickPrompt).trim();
    if (q) {
      router.push(`/createTravelPlan?ai=true&prompt=${encodeURIComponent(q)}`);
    } else {
      router.push("/createTravelPlan?ai=true");
    }
  };

  const handleGoRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(getRedeemEntryHref(redeemInput.trim().toUpperCase()));
  };

  const presetChips = isZh
    ? [
        { icon: MapPin, label: "成都3日美食慢游", prompt: "帮我规划一个成都3日美食慢游行程" },
        { icon: MapPin, label: "洛杉矶5日海岸自驾", prompt: "帮我规划一个美国洛杉矶5日自驾攻略" },
        { icon: MapPin, label: "东京经典4日暴走", prompt: "帮我规划一个日本东京经典4日游" },
        { icon: Camera, label: "攻略截图变成地图", prompt: "" },
      ]
    : [
        { icon: MapPin, label: "LA 5-Day Road Trip", prompt: "Plan a 5-day Los Angeles road trip" },
        { icon: MapPin, label: "Tokyo 4-Day Classic", prompt: "Plan a 4-day classic Tokyo trip" },
        { icon: MapPin, label: "Chengdu 3-Day Food", prompt: "Plan a 3-day Chengdu food & panda trip" },
        { icon: MapPin, label: "Paris 3-Day Art", prompt: "Plan a 3-day Paris art & cafe trip" },
      ];

  const marqueeItems = isZh
    ? [
        { icon: Globe2, text: "国内、海外都能用" },
        { icon: Compass, text: "手机打开就能语音导航" },
        { icon: Train, text: "地铁公交怎么换乘，一目了然" },
        { icon: Camera, text: "攻略截图一键变成地图" },
        { icon: Lock, text: "好路线可以设成付费才能看" },
        { icon: KeyRound, text: "分享码一次生成一批，拿去自己店里卖" },
        { icon: Smartphone, text: "边走边标记好去处" },
      ]
    : [
        { icon: Globe2, text: "Works in China and worldwide" },
        { icon: Compass, text: "Voice navigation right on your phone" },
        { icon: Train, text: "Clear metro and bus transfers" },
        { icon: Camera, text: "Turn guide screenshots into maps" },
        { icon: Lock, text: "Make your best routes paid-only" },
        { icon: KeyRound, text: "Make access codes in bulk to sell in your own shop" },
        { icon: Smartphone, text: "Pin great spots as you walk" },
      ];

  const codeGatedSteps = isZh
    ? [
        {
          title: "做一条你最拿手的路线",
          desc: "把你去过、玩得最好的地方画到地图上，配上照片、门票、交通和避坑提醒。AI 可以帮你起个草稿，你再慢慢改。",
        },
        {
          title: "设成「凭码解锁」，生成分享码",
          desc: "把路线设成「凭码解锁」，别人没有码就看不到具体地点。在「分享码管理」用积分生成分享码（如 PPG-8K4M-9X2P）：1 日码 1 积分，永久卡 6 积分，解锁你全部路线 30 天的阅读订阅码 6 积分。",
        },
        {
          title: "自己定价，在自己的店里卖",
          desc: "把分享码放到你的小红书店铺、闲鱼、微信或粉丝群里卖，价格你说了算，钱直接进你自己的口袋。PlanPinGo 不经手你的收款，也不抽成。",
        },
        {
          title: "读者输入分享码，看到完整路线",
          desc: "读者登录后点「兑换分享码」，输入你给的码，就能看到完整地图并跟着导航走。每个码只能用一次。",
        },
      ]
    : [
        {
          title: "Make a route you know best",
          desc: "Put the places you love on a map with photos, tickets, getting-there tips, and things to avoid. AI can draft it for you, then you polish it.",
        },
        {
          title: "Lock it and make access codes",
          desc: "Set the route to unlock-by-code so nobody sees the exact spots without a code. Make codes (e.g. PPG-8K4M-9X2P) with credits in Access codes: a 1-day code is 1 credit, a permanent code is 6, and a 30-day pass to all your routes is 6.",
        },
        {
          title: "Set your price, sell in your own shop",
          desc: "Sell the codes on your own Gumroad, Patreon, newsletter, or social shop. You set the price and keep all the money. PlanPinGo never touches your sales and takes no cut.",
        },
        {
          title: "Readers enter the code and see it all",
          desc: "Readers sign in, press Redeem a code, and enter your code to see the full map and follow it with navigation. Each code works once.",
        },
      ];

  const pricingPlans = isZh
    ? [
        {
          name: "个人探索版",
          tag: "免费创作",
          price: "¥0",
          priceNote: "免费",
          sub: "自己规划出行，或免费分享给所有人",
          highlight: false,
          features: [
            "说一句话，AI 帮你排好行程",
            "手机上跟着语音导航走",
            "边走边标记好去处",
            "路线可以免费公开，也可以只自己看",
          ],
          ctaText: "免费开始创作",
          ctaHref: "/createTravelPlan?ai=true",
        },
        {
          name: "短期 1 日分享码",
          tag: "24 小时有效期",
          price: "1 积分",
          priceNote: "每个码，低至约 ¥3.1",
          sub: "读者兑换后 24 小时内能看完整路线、跟着导航走",
          highlight: false,
          features: [
            "每个分享码消耗 1 积分",
            "积分永不过期，各种码通用",
            "一次生成一批，方便放到店里自动发货",
            "每个码只能用一次，兑换后 24 小时有效",
          ],
          ctaText: "购买积分",
          ctaHref: "/credits",
        },
        {
          name: "永久解锁卡",
          tag: "永久绑定",
          price: "6 积分",
          priceNote: "每个码，低至约 ¥18.4",
          sub: "读者兑换后，这条路线一直留在 TA 的账号里",
          highlight: true,
          features: [
            "每个分享码消耗 6 积分",
            "没有码的人看不到具体地点",
            "每个码只能用一次，路线永久归读者",
            "卖多少钱你定，平台不抽成",
          ],
          ctaText: "购买积分",
          ctaHref: "/credits",
        },
      ]
    : [
        {
          name: "Personal Explorer",
          tag: "Free Forever",
          price: "$0",
          priceNote: "Free",
          sub: "Plan your own trips or share routes free with everyone",
          highlight: false,
          features: [
            "Say where you want to go, AI plans the days",
            "Follow voice navigation on your phone",
            "Pin great spots as you walk",
            "Share routes free or keep them private",
          ],
          ctaText: "Start Free",
          ctaHref: "/createTravelPlan?ai=true",
        },
        {
          name: "1-Day Pass Code",
          tag: "24h Access",
          price: "1 credit",
          priceNote: "per code, from about $0.43",
          sub: "Readers see the full route and navigation for 24 hours",
          highlight: false,
          features: [
            "1 credit per code",
            "Credits never expire and work for every code type",
            "Make a batch at once for your shop's auto-delivery",
            "Each code works once, for 24 hours after redeeming",
          ],
          ctaText: "Buy credits",
          ctaHref: "/credits",
        },
        {
          name: "Permanent Pass Code",
          tag: "Saved for good",
          price: "6 credits",
          priceNote: "per code, from about $2.60",
          sub: "The route stays in the reader's account for good",
          highlight: true,
          features: [
            "6 credits per code",
            "No code, no exact spots",
            "Each code works once; the reader keeps the route",
            "You set the price, we take no cut",
          ],
          ctaText: "Buy credits",
          ctaHref: "/credits",
        },
      ];

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-white font-poppins">
      {/* ═══════════════════════════════════════════════════════════════════════
          1. CINEMATIC OBSIDIAN AURORA HERO
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="relative bg-[#070812] text-white overflow-hidden">
        {/* Lightweight CSS Aurora Mesh (GPU-friendly, 0 heavy blur-3xl blobs) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 68% 55% at 18% 15%, rgba(29,135,204,0.26), transparent 65%)",
          }}
        />
        {/* Crisp subtle dot grid */}
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.24) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy + Live Prompt Bar */}
            <div className="lg:col-span-6 space-y-6 sm:space-y-7">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.12] text-balance">
                {isZh ? (
                  <>
                    说出想去哪，
                    <span className="block mt-1.5 text-brand-300">
                      行程就画在地图上
                    </span>
                  </>
                ) : (
                  <>
                    Say where you want to go.
                    <span className="block mt-1.5 text-brand-300">
                      Get your trip on a map.
                    </span>
                  </>
                )}
              </h1>

              <p className="text-base sm:text-lg text-gray-300/90 leading-relaxed max-w-xl">
                {isZh
                  ? "打一句话或贴一张攻略截图，AI 帮你把要去的地方标在地图上、排好每天怎么走，出门用手机跟着语音导航就行。你踩过的好路线，还能设成「凭码解锁」卖给读者，赚的钱全归你。"
                  : "Type a sentence or paste a guide screenshot. AI puts the places on a map and plans each day, and your phone guides you there with voice navigation. Got a great route? Lock it and sell access codes to readers. You keep all the money."}
              </p>

              {/* Quick-Start Prompt Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleQuickStart();
                }}
                className="max-w-xl"
              >
                <div className="flex items-center gap-2 bg-[#12142a] border border-white/25 rounded-2xl p-1.5 pl-4 transition-shadow focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-400/60">
                  <Sparkles className="w-4 h-4 text-brand-400 flex-shrink-0" />
                  <input
                    type="text"
                    aria-label={isZh ? "想去哪儿" : "Where do you want to go"}
                    value={quickPrompt}
                    onChange={(e) => setQuickPrompt(e.target.value)}
                    placeholder={
                      isZh
                        ? "想去哪儿？试试「洛杉矶5日自驾」或「成都周末」…"
                        : "Where to? Try 'Tokyo 4 days' or 'LA road trip'…"
                    }
                    className="flex-1 bg-transparent text-base sm:text-sm text-white placeholder-gray-400 focus:outline-none py-2.5 min-w-0"
                  />
                  <Button
                    type="submit"
                    className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 h-11 flex items-center gap-1.5 flex-shrink-0"
                  >
                    <span className="text-xs sm:text-sm">{isZh ? "AI 生成" : "Generate"}</span>
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </form>

              {/* Instant Preset Chips */}
              <div className="flex flex-wrap gap-2">
                {presetChips.map((chip) => {
                  const ChipIcon = chip.icon;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleQuickStart(chip.prompt)}
                      className="tap-area px-3 py-2 rounded-full text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-gray-200 transition-colors flex items-center gap-1.5"
                    >
                      <ChipIcon className="w-3.5 h-3.5 text-brand-300" />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Secondary Actions: Direct Redeem Entry + Free Map Editor */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href={getRedeemEntryHref()}>
                  <Button
                    size="lg"
                    variant="outline"
                    className="rounded-2xl border-white/20 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white font-semibold px-6 h-12"
                  >
                    <KeyRound className="w-4 h-4 mr-2 text-brand-300" />
                    {isZh ? "输入分享码解锁路线" : "Redeem Access Code"}
                  </Button>
                </Link>
                <Link href="/createTravelPlan">
                  <Button
                    size="lg"
                    variant="outline"
                    className="rounded-2xl border-white/20 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white font-semibold px-6 h-12"
                  >
                    <MapPin className="w-4 h-4 mr-2 text-brand-300" />
                    {isZh ? "自己动手画路线" : "Draw a route yourself"}
                  </Button>
                </Link>
              </div>
            </div>

            {/* Right Interactive 3D Map Showcase */}
            <div className="lg:col-span-6">
              <HolographicMapShowcase language={language} />
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          2. INFINITE CAPABILITY MARQUEE TICKER
      ═══════════════════════════════════════════════════════════════════════ */}
      <div className="bg-[#0b0d1b] border-y border-white/10 py-3.5 overflow-hidden select-none">
        <div className="animate-marquee flex items-center gap-4">
          {[...marqueeItems, ...marqueeItems].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={idx}
                aria-hidden={idx >= marqueeItems.length || undefined}
                className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-xs sm:text-sm font-medium text-gray-200 whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" />
                <span>{item.text}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          3. CODE-GATED 4-STEP WORKFLOW + INSTANT /REDEEM ENTRY BAR
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
                {isZh
                  ? "会玩就能赚钱：把你的路线卖给读者"
                  : "Know great places? Sell your routes"}
              </h2>
              <p className="text-gray-500 text-sm sm:text-base mt-2 max-w-2xl leading-relaxed">
                {isZh
                  ? "旅行博主、攻略达人、本地向导，或者只是比别人更会玩的你：把路线做成地图，读者花钱买码解锁。四步就能开始，收入全归你。手里有码？右边直接兑换。"
                  : "Travel bloggers, local guides, or anyone who knows a place well: turn your route into a map and readers pay you for a code to unlock it. Four steps to start, and you keep all the money. Have a code? Redeem it on the right."}
              </p>
            </div>

            {/* Quick Redeem Box that opens the redeem dialog with the code filled in */}
            <form
              onSubmit={handleGoRedeem}
              className="w-full lg:w-auto flex items-center gap-2 bg-white p-2 rounded-2xl border border-gray-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200"
            >
              <KeyRound className="w-4 h-4 text-brand-600 ml-2 flex-shrink-0" />
              <input
                type="text"
                aria-label={isZh ? "分享码" : "Access code"}
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                placeholder={isZh ? "输入分享码，如 PPG-8K4M-9X2P" : "Enter code e.g. PPG-8K4M-9X2P"}
                className="flex-1 lg:w-60 text-xs sm:text-sm font-mono uppercase tracking-wider text-gray-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-gray-500 focus:outline-none min-w-0 px-1 py-1.5"
              />
              <Button
                type="submit"
                className="rounded-xl text-sm font-bold px-4 h-10 flex-shrink-0"
              >
                {isZh ? "立即兑换" : "Redeem"}
              </Button>
            </form>
          </div>

          {/* The four steps are drawn as stops on one route */}
          <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {codeGatedSteps.map((item, idx) => {
              const isLast = idx === codeGatedSteps.length - 1;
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
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          4. INTERACTIVE SPOTLIGHT BENTO GRID (DARK OBSIDIAN SHOWCASE)
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#070812] text-white relative overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 60% 45% at 50% 0%, rgba(29,135,204,0.2), transparent 65%)",
          }}
        />
        <div className="relative z-10 max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-balance">
              {isZh ? "从想去哪，到走到哪，都帮你搞定" : "From Idea to Doorstep"}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
            {/* Bento 1 (Wide): Dual-Engine Global AI */}
            <SpotlightCard className="md:col-span-4 p-6 sm:p-8 flex flex-col justify-between">
              <div className="max-w-lg">
                <div className="w-11 h-11 rounded-2xl bg-brand-500/15 border border-brand-400/30 flex items-center justify-center text-brand-300 mb-4">
                  <Globe2 className="w-5 h-5" />
                </div>
                <h3 className="text-xl sm:text-2xl font-bold mb-2">
                  {isZh ? "AI 帮你排行程，国内海外都行" : "AI Plans Your Trip, Anywhere"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "说一句「成都 3 天吃吃喝喝」，或贴一张小红书攻略截图，几秒钟就把地点标好、按顺路排好每天的路线，地铁公交怎么换乘也一起算好。"
                    : "Say \"3 days of food in Chengdu\" or paste a guide screenshot. In seconds the places are pinned, each day is put in a sensible order, and transit changes are worked out."}
                </p>
              </div>
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { icon: Camera, title: isZh ? "文字 / 截图" : "Text / Photo", sub: isZh ? "贴上攻略就能认" : "Paste a guide" },
                  { icon: MapPin, title: isZh ? "国内出行" : "In China", sub: isZh ? "地铁公交都算好" : "Metro & bus" },
                  { icon: Globe2, title: isZh ? "海外出行" : "Worldwide", sub: isZh ? "欧美日韩都能找到" : "US, EU, Japan…" },
                  { icon: Zap, title: isZh ? "顺路排序" : "Smart order", sub: isZh ? "一键重排不走回头路" : "No backtracking" },
                ].map((node) => {
                  const NodeIcon = node.icon;
                  return (
                  <div
                    key={node.title}
                    className="rounded-2xl bg-white/[0.04] border border-white/10 p-3"
                  >
                    <NodeIcon className="w-4 h-4 mb-2 text-brand-300" />
                    <div className="text-xs font-bold text-white">{node.title}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{node.sub}</div>
                  </div>
                  );
                })}
              </div>
            </SpotlightCard>

            {/* Bento 2: 3D In-App Voice Navigation */}
            <SpotlightCard className="md:col-span-2 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 mb-4">
                  <Compass className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold mb-2">
                  {isZh ? "手机上跟着导航走" : "Navigation on Your Phone"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "打开网页就能用，地图跟着你转，语音提醒哪里转弯、哪站上下车，不用另外装 App。"
                    : "Works right in your browser: the map turns with you and a voice tells you where to turn and which stop to get off. No app to install."}
                </p>
              </div>
              <div className="mt-6 rounded-2xl bg-gradient-to-b from-cyan-950/60 to-slate-950 border border-cyan-400/20 p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
                    <Navigation className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      {isZh ? "前方 120m 右转" : "Right in 120m"}
                    </div>
                    <div className="text-[11px] text-cyan-300/80 flex items-center gap-1 mt-0.5">
                      <Volume2 className="w-3 h-3" />
                      {isZh ? "语音引导中" : "Voice active"}
                    </div>
                  </div>
                </div>
                <div className="flex items-end gap-1 h-6">
                  {[0, 150, 300, 450].map((delay) => (
                    <span
                      key={delay}
                      className="w-1 h-full rounded-full bg-cyan-400 animate-voice-bar"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </div>
              </div>
            </SpotlightCard>

            {/* Bento 3: Composite Spot Card & Live GPS Quick Pins */}
            <SpotlightCard className="md:col-span-2 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-pink-500/15 border border-pink-400/30 flex items-center justify-center text-pink-300 mb-4">
                  <MapPin className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold mb-2">
                  {isZh ? "每个地点都是一张小攻略" : "Every Stop Is a Mini Guide"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "走到好地方点一下「快捷标记」，位置自动记下；每个地点都能放照片、门票、怎么去和避坑提醒。"
                    : "Tap Quick Pin at a great spot to save where you are. Add photos, tickets, how to get there, and things to avoid to every stop."}
                </p>
              </div>
              <div className="mt-6 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {isZh ? "宽窄巷子 · 实地踩点" : "Kuanzhai Alley"}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300">
                    {isZh ? "已标记" : "Pinned"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/15 text-amber-300">
                    <Ticket className="w-3 h-3" /> {isZh ? "免门票直入" : "Free Entry"}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-400/15 text-brand-300">
                    {isZh ? "建议 2 小时" : "2 hrs"}
                  </span>
                </div>
              </div>
            </SpotlightCard>

            {/* Bento 4 (Wide): Code-Gated Access & Batch Export Studio (Pure SaaS!) */}
            <SpotlightCard className="md:col-span-4 p-6 sm:p-8 flex flex-col justify-between">
              <div className="max-w-lg">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 mb-4">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h3 className="text-xl sm:text-2xl font-bold mb-2">
                  {isZh ? "你的路线，也能卖钱" : "Your Routes Can Earn Money"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "把私藏路线设成「凭码解锁」，生成一批分享码（如 PPG-8K4M-9X2P），放到你的小红书、闲鱼或微信里卖。读者输入码就能看到完整路线。价格你定，钱直接到你手里，平台不抽成。"
                    : "Lock your best route, make a batch of access codes (e.g. PPG-8K4M-9X2P), and sell them wherever your audience is. Readers enter a code to see the full route. You set the price and keep the money; we take no cut."}
                </p>
              </div>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    icon: Lock,
                    label: isZh ? "没码看不到具体地点" : "No code, no spots",
                    sub: "PPG-8K4M-9X2P",
                    accent: "text-brand-300",
                  },
                  {
                    icon: FileSpreadsheet,
                    label: isZh ? "一次生成一批码" : "Make codes in bulk",
                    sub: isZh ? "方便放到店里自动发货" : "Ready for auto-delivery",
                    accent: "text-amber-300",
                  },
                  {
                    icon: Download,
                    label: isZh ? "一码一用 · 路线归读者" : "One code, one reader",
                    sub: isZh ? "兑换后进入我的旅行计划" : "Added to My plans",
                    accent: "text-emerald-300",
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.label}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex items-start gap-3"
                    >
                      <Icon className={cn("w-5 h-5 flex-shrink-0 mt-0.5", m.accent)} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-100 truncate">{m.label}</div>
                        <div className="text-[11px] font-mono text-gray-400 truncate mt-0.5">{m.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          5. TRANSPARENT 1ST-PARTY SAAS CREDIT PACKS
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-slate-50/70 border-t border-gray-100">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight text-balance">
              {isZh ? "自己用免费，想卖路线再买积分" : "Free to Use. Buy Credits Only to Sell"}
            </h2>
            <p className="text-sm sm:text-base text-gray-500 mt-2">
              {isZh
                ? "积分只用来生成分享码，买一次永久有效。你卖路线赚的钱，平台一分不抽。"
                : "Credits are only for making access codes and never expire. Whatever you earn from your routes, we take none of it."}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {pricingPlans.map((pack) => (
              <div
                key={pack.name}
                className={cn(
                  "rounded-3xl p-6 sm:p-8 flex flex-col justify-between transition-all",
                  pack.highlight
                    ? "bg-[#0b0e1f] text-white border-2 border-brand-500"
                    : "bg-white text-gray-900 border border-gray-200/90 shadow-sm"
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span className="text-sm font-bold">{pack.name}</span>
                    <span
                      className={cn(
                        "text-[11px] font-bold px-2.5 py-0.5 rounded-full",
                        pack.highlight
                          ? "bg-brand-600 text-white"
                          : "bg-brand-50 text-brand-700"
                      )}
                    >
                      {pack.tag}
                    </span>
                  </div>

                  <div className="flex items-baseline flex-wrap gap-2 mb-1">
                    <span className="text-3xl sm:text-4xl font-extrabold">{pack.price}</span>
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        pack.highlight ? "text-brand-300" : "text-brand-600"
                      )}
                    >
                      · {pack.priceNote}
                    </span>
                  </div>
                  <p
                    className={cn(
                      "text-xs mb-6",
                      pack.highlight ? "text-gray-400" : "text-gray-500"
                    )}
                  >
                    {pack.sub}
                  </p>

                  <ul className="space-y-3 mb-8">
                    {pack.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 text-xs sm:text-sm">
                        <CheckCircle2
                          className={cn(
                            "w-4 h-4 flex-shrink-0 mt-0.5",
                            pack.highlight ? "text-emerald-400" : "text-brand-600"
                          )}
                        />
                        <span className={pack.highlight ? "text-gray-200" : "text-gray-600"}>
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link href={pack.ctaHref}>
                  <Button
                    className={cn(
                      "w-full h-11 rounded-2xl font-bold text-xs sm:text-sm",
                      pack.highlight
                        ? "bg-brand-600 hover:bg-brand-700 text-white"
                        : "bg-slate-900 hover:bg-slate-800 text-white border-0"
                    )}
                  >
                    {pack.ctaText}
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          6. LAUNCHPAD CTA BANNER
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="relative rounded-[32px] overflow-hidden bg-[#0a0c1a] text-white p-8 sm:p-14 text-center shadow-2xl">
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 20% 20%, rgba(29,135,204,0.32), transparent 60%)",
              }}
            />
            <div className="relative z-10 max-w-2xl mx-auto space-y-5">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-balance">
                {isZh ? "现在就做你的第一条路线" : "Make Your First Route Today"}
              </h2>
              <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
                {isZh
                  ? "自己出去玩用它导航，发给朋友一起看，或者把拿手路线卖给读者赚点钱，都从这里开始。"
                  : "Use it to get around on your own trips, share it with friends, or sell your best routes to readers. It all starts here."}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link href="/createTravelPlan?ai=true" className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold px-8 h-12"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {isZh ? "免费试试 AI 排行程" : "Try the AI Planner Free"}
                  </Button>
                </Link>
                <Link href={getRedeemEntryHref()} className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto rounded-2xl border-white/20 bg-white/[0.06] text-white hover:bg-white/15 hover:text-white font-semibold px-8 h-12"
                  >
                    <KeyRound className="w-4 h-4 mr-2 text-amber-300" />
                    {isZh ? "凭分享码解锁路线" : "Redeem Access Code"}
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          7. CLEAN MODERN FOOTER
      ═══════════════════════════════════════════════════════════════════════ */}
      <footer className="border-t border-gray-100 bg-slate-50/70 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-gray-500">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-base text-gray-900">
              Plan<span className="text-brand-600">Pin</span>Go
            </span>
            <span className="text-gray-300">·</span>
            <span>{isZh ? "把旅行路线画在地图上" : "Your trips, on a map"}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-medium">
            <Link href="/travelPlans" className="hover:text-brand-600 transition-colors">
              {isZh ? "精选路线广场" : "Explore Routes"}
            </Link>
            <Link href="/createTravelPlan?ai=true" className="hover:text-brand-600 transition-colors">
              {isZh ? "AI 地图规划" : "AI Map Planner"}
            </Link>
            <Link href={getRedeemEntryHref()} className="hover:text-brand-600 transition-colors">
              {isZh ? "兑换分享码" : "Redeem Code"}
            </Link>
            <Link href="/credits" className="hover:text-brand-600 transition-colors">
              {isZh ? "购买积分" : "Buy Credits"}
            </Link>
            <Link href="/creator" className="hover:text-brand-600 transition-colors">
              {isZh ? "分享码管理" : "Access Codes"}
            </Link>
            <a
              href="mailto:l2025y@foxmail.com"
              className="hover:text-brand-600 transition-colors"
            >
              l2025y@foxmail.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
