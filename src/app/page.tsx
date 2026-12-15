"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { Poppins } from "next/font/google";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/store/languageStore";
import { API_BASE_URL } from "@/lib/http";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  ArrowRight,
  Compass,
  Globe2,
  MapPin,
  Navigation,
  Store,
  Share2,
  Eye,
  Heart,
  Layers,
  Ticket,
  Coins,
  QrCode,
  KeyRound,
  CreditCard,
  Smartphone,
  Volume2,
  ChevronRight,
  Send,
  Camera,
  Train,
} from "lucide-react";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",
});

// ─── Interactive Hero Demo Cities ─────────────────────────────────────────────
interface DemoCity {
  id: string;
  flag: string;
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
    flag: "🇨🇳",
    nameZh: "成都",
    nameEn: "Chengdu",
    engineZh: "高德精准引擎",
    engineEn: "Amap Engine",
    modeZh: "🚇 地铁 + 步行",
    modeEn: "🚇 Metro + Walk",
    statsZh: "4 站 · 18.6 km · 52 分钟",
    statsEn: "4 stops · 18.6 km · 52 min",
    navHintZh: "地铁 3 号线 · 熊猫大道站 A 口出",
    navHintEn: "Metro Line 3 · Panda Ave Exit A",
    accent: "#a855f7",
    accentSoft: "rgba(168,85,247,0.35)",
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
    flag: "🇺🇸",
    nameZh: "洛杉矶",
    nameEn: "Los Angeles",
    engineZh: "全球 OSM 引擎",
    engineEn: "Global OSM Engine",
    modeZh: "🚗 沿海自驾",
    modeEn: "🚗 Coastal Drive",
    statsZh: "4 站 · 46.2 km · 1 小时 15 分",
    statsEn: "4 stops · 46.2 km · 1h 15m",
    navHintZh: "沿 Pacific Coast Hwy 南行 4.2 公里",
    navHintEn: "Head south on Pacific Coast Hwy 4.2 km",
    accent: "#06b6d4",
    accentSoft: "rgba(6,182,212,0.35)",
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
    flag: "🇯🇵",
    nameZh: "东京",
    nameEn: "Tokyo",
    engineZh: "全球双引擎",
    engineEn: "Global Engine",
    modeZh: "🚇 山手线推荐",
    modeEn: "🚇 Yamanote Line",
    statsZh: "4 站 · 21.4 km · 48 分钟",
    statsEn: "4 stops · 21.4 km · 48 min",
    navHintZh: "银座线直达涩谷 · 出口步行 180m",
    navHintEn: "Ginza Line to Shibuya · 180m walk",
    accent: "#ec4899",
    accentSoft: "rgba(236,72,153,0.35)",
    pathD: "M 358 84 C 318 118, 286 154, 244 162 S 164 148, 126 178 S 88 228, 72 222",
    stops: [
      { x: 358, y: 84, labelZh: "浅草寺", labelEn: "Senso-ji", tagZh: "清晨避人流", tagEn: "Early Visit" },
      { x: 244, y: 162, labelZh: "银座", labelEn: "Ginza", tagZh: "咖啡与买手", tagEn: "Shopping" },
      { x: 126, y: 178, labelZh: "东京塔", labelEn: "Tokyo Tower", tagZh: "芝公园机位", tagEn: "Photo Spot" },
      { x: 72, y: 222, labelZh: "涩谷 SKY", labelEn: "Shibuya SKY", tagZh: "日落票必抢", tagEn: "Sunset Deck" },
    ],
  },
];

interface MarketplaceGuide {
  id: number;
  name: string;
  description?: string;
  price?: number;
  isPaid?: boolean;
  isPurchased?: boolean;
  currencyCode?: string;
  coverImgUrl?: string | null;
  previewCoords?: Array<[number, number]>;
  coarseCenter?: [number, number] | null;
  days?: number;
  places?: number;
  views?: number;
  favoritesCount?: number;
  authorName?: string;
}

function buildStaticMapCover(
  coords?: Array<[number, number]>,
  isLockedPaid = false,
  coarseCenter?: [number, number] | null
): string | null {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  if (isLockedPaid) {
    if (!coarseCenter) return null;
    return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${coarseCenter[0].toFixed(1)},${coarseCenter[1].toFixed(1)},10,0/640x360@2x?access_token=${token}`;
  }
  if (!coords || coords.length === 0) return null;
  const valid = coords.filter(
    (c) => Array.isArray(c) && !Number.isNaN(c[0]) && !Number.isNaN(c[1]) && !(c[0] === 0 && c[1] === 0)
  );
  if (valid.length === 0) return null;
  const pins = valid
    .slice(0, 8)
    .map(([lng, lat], i) => `pin-s-${i + 1}+7c3aed(${lng.toFixed(5)},${lat.toFixed(5)})`)
    .join(",");
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pins}/auto/640x360@2x?padding=48&access_token=${token}`;
}

// ─── Interactive Holographic 3D Map Showcase (Hero Right) ─────────────────────
function HolographicMapShowcase({ language }: { language: "zh" | "en" }) {
  const [cityIdx, setCityIdx] = useState(0);
  const [activeStopIdx, setActiveStopIdx] = useState(1);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStopIdx((prev) => (prev + 1) % 4);
    }, 2600);
    return () => clearInterval(timer);
  }, [cityIdx]);

  const city = DEMO_CITIES[cityIdx];
  const activeStop = city.stops[activeStopIdx] || city.stops[0];

  return (
    <div className="relative w-full max-w-[540px] mx-auto">
      {/* Subtle outer aurora rim (pure CSS radial, zero heavy blur-3xl lag) */}
      <div
        className="absolute -inset-px rounded-[28px] opacity-80 pointer-events-none transition-all duration-700"
        style={{
          background: `linear-gradient(135deg, ${city.accent}, rgba(236,72,153,0.45), rgba(56,189,248,0.45))`,
        }}
      />

      <div className="relative rounded-[27px] bg-[#0c0e1c]/95 border border-white/10 overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
        {/* Top Window Bar + Interactive City Switcher */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-1.5">
            {DEMO_CITIES.map((c, idx) => {
              const active = idx === cityIdx;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCityIdx(idx);
                    setActiveStopIdx(0);
                  }}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-semibold transition-all flex items-center gap-1",
                    active
                      ? "bg-white text-gray-950 shadow-sm"
                      : "text-gray-400 hover:text-white hover:bg-white/10"
                  )}
                >
                  <span>{c.flag}</span>
                  <span>{language === "zh" ? c.nameZh : c.nameEn}</span>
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
            <defs>
              <linearGradient id={`grad-${city.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={city.accent} />
                <stop offset="50%" stopColor="#ec4899" />
                <stop offset="100%" stopColor="#38bdf8" />
              </linearGradient>
              <filter id="neon-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Subtle fake city roads */}
            <g stroke="rgba(148,163,184,0.12)" strokeWidth="1.2" fill="none">
              <path d="M 20 80 L 420 120" />
              <path d="M 10 175 L 430 155" />
              <path d="M 40 250 L 410 215" />
              <path d="M 110 20 L 145 280" />
              <path d="M 245 15 L 220 285" />
              <path d="M 340 20 L 365 275" />
            </g>

            {/* Outer soft route glow */}
            <path
              d={city.pathD}
              fill="none"
              stroke={`url(#grad-${city.id})`}
              strokeWidth="8"
              strokeLinecap="round"
              opacity="0.24"
            />

            {/* Crisp solid route */}
            <path
              d={city.pathD}
              fill="none"
              stroke={`url(#grad-${city.id})`}
              strokeWidth="3.5"
              strokeLinecap="round"
              filter="url(#neon-glow)"
            />

            {/* Flowing neon energy dashes */}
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
              <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
                <span>{language === "zh" ? "3D 网页导航中" : "3D In-App Nav"}</span>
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
                  className="text-[10px] font-bold text-white px-1.5 py-0.5 rounded-md"
                  style={{ backgroundColor: city.accent }}
                >
                  #{activeStopIdx + 1}
                </span>
                <span className="text-xs font-bold text-white truncate">
                  {language === "zh" ? activeStop.labelZh : activeStop.labelEn}
                </span>
                <span className="text-[10px] text-amber-300 bg-amber-400/15 border border-amber-300/20 px-1.5 py-0.5 rounded-full flex-shrink-0">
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
              className="flex-shrink-0 px-3 py-1.5 rounded-xl bg-white text-gray-950 text-xs font-bold hover:bg-purple-50 transition-colors flex items-center gap-1"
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
  const [pos, setPos] = useState({ x: 0, y: 0, visible: false });

  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, visible: true });
      }}
      onMouseLeave={() => setPos((p) => ({ ...p, visible: false }))}
      className={cn(
        "relative rounded-3xl bg-[#0d1021] border border-white/10 overflow-hidden transition-colors duration-300 hover:border-purple-400/40",
        className
      )}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.visible ? 1 : 0,
          background: `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, rgba(168,85,247,0.18), transparent 65%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

// ─── Main Homepage ────────────────────────────────────────────────────────────
export default function Home() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [quickPrompt, setQuickPrompt] = useState("");
  const [featuredGuides, setFeaturedGuides] = useState<MarketplaceGuide[]>([]);
  const [guidesLoading, setGuidesLoading] = useState(true);

  // Logged-in users default to My Travel Plans (/packets) unless explicitly visiting /?home=1
  useEffect(() => {
    if (authLoading || !isAuthenticated || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("home") !== "1") {
      router.replace("/packets");
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/marketplace?limit=6&sort=popular`)
      .then((r) => r.json())
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setFeaturedGuides(list.slice(0, 6));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setGuidesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQuickStart = (promptText?: string) => {
    const q = (promptText ?? quickPrompt).trim();
    if (q) {
      router.push(`/createTravelPlan?ai=true&prompt=${encodeURIComponent(q)}`);
    } else {
      router.push("/createTravelPlan?ai=true");
    }
  };

  const presetChips = isZh
    ? [
        { flag: "🇨🇳", label: "成都3日美食慢游", prompt: "帮我规划一个成都3日美食慢游行程" },
        { flag: "🇺🇸", label: "洛杉矶5日海岸自驾", prompt: "帮我规划一个美国洛杉矶5日自驾攻略" },
        { flag: "🇯🇵", label: "东京经典4日暴走", prompt: "帮我规划一个日本东京经典4日游" },
        { flag: "📸", label: "小红书截图转地图", prompt: "" },
      ]
    : [
        { flag: "🇺🇸", label: "LA 5-Day Road Trip", prompt: "Plan a 5-day Los Angeles road trip" },
        { flag: "🇯🇵", label: "Tokyo 4-Day Classic", prompt: "Plan a 4-day classic Tokyo trip" },
        { flag: "🇨🇳", label: "Chengdu 3-Day Food", prompt: "Plan a 3-day Chengdu food & panda trip" },
        { flag: "🇫🇷", label: "Paris 3-Day Art", prompt: "Plan a 3-day Paris art & cafe trip" },
      ];

  const marqueeItems = isZh
    ? [
        { icon: Globe2, text: "中国高德 + 全球 OSM 双引擎定位" },
        { icon: Compass, text: "网页内 3D 实时语音导航 + 手机罗盘跟随" },
        { icon: Train, text: "国内地铁/公交分段画线与换乘站标点" },
        { icon: Camera, text: "小红书/攻略截图一键识别生成地图" },
        { icon: Store, text: "攻略集市上架变现 · Stripe & 兑换码" },
        { icon: Share2, text: "一键分享全程总览 · 支持访客克隆" },
        { icon: Smartphone, text: "PWA 添加桌面 · 媲美原生 App 体验" },
      ]
    : [
        { icon: Globe2, text: "Dual-Engine Global & China Geocoding" },
        { icon: Compass, text: "In-App 3D Voice Navigation + Live Compass" },
        { icon: Train, text: "Multi-Segment Metro & Bus Transfer Routing" },
        { icon: Camera, text: "Turn Travel Screenshots into Live Maps" },
        { icon: Store, text: "Creator Guide Marketplace · Stripe & Codes" },
        { icon: Share2, text: "1-Click Trip Overview Share & Fork" },
        { icon: Smartphone, text: "PWA Home-Screen App Experience" },
      ];

  return (
    <div className={cn("min-h-screen w-full overflow-x-hidden bg-white font-poppins", poppins.variable)}>
      {/* ═══════════════════════════════════════════════════════════════════════
          1. CINEMATIC OBSIDIAN AURORA HERO
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="relative bg-[#070812] text-white overflow-hidden">
        {/* Lightweight CSS Aurora Mesh (GPU-friendly, 0 heavy blur-3xl blobs) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 68% 55% at 18% 15%, rgba(139,92,246,0.28), transparent 65%), radial-gradient(ellipse 55% 50% at 86% 24%, rgba(236,72,153,0.22), transparent 60%), radial-gradient(ellipse 50% 45% at 62% 88%, rgba(6,182,212,0.18), transparent 65%)",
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
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/15 text-xs sm:text-sm font-medium text-purple-200 backdrop-blur-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>
                  {isZh
                    ? "AI 全球地图规划 · 3D 实时导航 · 攻略集市"
                    : "Global AI Maps · 3D In-App Nav · Guide Marketplace"}
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08]">
                {isZh ? (
                  <>
                    一句话，生成你的
                    <span className="block mt-1.5 bg-gradient-to-r from-purple-400 via-pink-400 to-cyan-300 bg-clip-text text-transparent">
                      3D 交互旅行地图
                    </span>
                  </>
                ) : (
                  <>
                    Turn Ideas into
                    <span className="block mt-1.5 bg-gradient-to-r from-purple-400 via-pink-400 to-cyan-300 bg-clip-text text-transparent">
                      Live 3D Travel Maps
                    </span>
                  </>
                )}
              </h1>

              <p className="text-base sm:text-lg text-gray-300/90 leading-relaxed max-w-xl">
                {isZh
                  ? "告诉 AI 想去哪儿或丢一张攻略截图，自动完成国内/海外精准打点、路线耗时与换乘规划。出发时直接在网页开启 3D 语音导航，还能把私藏路线打包上架变现。"
                  : "Describe any trip or drop a screenshot. PlanPinGo plots verified pins worldwide, builds routes, guides you with 3D voice navigation, and lets creators sell curated map guides."}
              </p>

              {/* Glowing Quick-Start Prompt Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleQuickStart();
                }}
                className="relative group max-w-xl"
              >
                <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-purple-500 via-pink-500 to-cyan-400 opacity-60 group-focus-within:opacity-100 transition-opacity duration-300" />
                <div className="relative flex items-center gap-2 bg-[#0e1022] rounded-2xl p-1.5 pl-4">
                  <Sparkles className="w-4 h-4 text-purple-400 flex-shrink-0" />
                  <input
                    type="text"
                    value={quickPrompt}
                    onChange={(e) => setQuickPrompt(e.target.value)}
                    placeholder={
                      isZh
                        ? "想去哪儿？试试「洛杉矶5日自驾」或「成都周末」…"
                        : "Where to? Try 'Tokyo 4 days' or 'LA road trip'…"
                    }
                    className="flex-1 bg-transparent text-sm text-white placeholder-gray-400 focus:outline-none py-2.5 min-w-0"
                  />
                  <Button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 font-semibold px-4 h-10 flex items-center gap-1.5 flex-shrink-0 shadow-lg"
                  >
                    <span className="text-xs sm:text-sm">{isZh ? "AI 生成" : "Generate"}</span>
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </form>

              {/* Instant Preset Chips */}
              <div className="flex flex-wrap gap-2">
                {presetChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleQuickStart(chip.prompt)}
                    className="px-3 py-1.5 rounded-full text-xs font-medium bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-gray-200 transition-all active:scale-95 flex items-center gap-1.5"
                  >
                    <span>{chip.flag}</span>
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>

              {/* Secondary Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/travelPlans">
                  <Button
                    size="lg"
                    className="rounded-2xl bg-white text-gray-950 hover:bg-purple-50 font-bold px-6 h-12 shadow-xl"
                  >
                    <Store className="w-4 h-4 mr-2 text-purple-600" />
                    {isZh ? "逛逛攻略市场" : "Explore Marketplace"}
                  </Button>
                </Link>
                <Link href="/createTravelPlan">
                  <Button
                    size="lg"
                    variant="outline"
                    className="rounded-2xl border-white/20 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white font-semibold px-6 h-12"
                  >
                    <MapPin className="w-4 h-4 mr-2 text-pink-400" />
                    {isZh ? "空白地图自由创作" : "Open Map Editor"}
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
                className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-xs sm:text-sm font-medium text-gray-200 whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                <span>{item.text}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          3. LIVE FEATURED MARKETPLACE GUIDES
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 via-white to-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-purple-600 bg-purple-50 border border-purple-100 px-3 py-1 rounded-full mb-3">
                <Store className="w-3.5 h-3.5" />
                {isZh ? "真实用户地图攻略" : "Live Guide Marketplace"}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-gray-900 tracking-tight">
                {isZh ? "拿来就能走的精选地图" : "Ready-to-Go Interactive Maps"}
              </h2>
              <p className="text-gray-500 text-sm sm:text-base mt-2 max-w-xl">
                {isZh
                  ? "每一份攻略都是可直接导航的活地图：点开看路线总览、避坑贴士，一键克隆成你的专属行程。"
                  : "Every guide is a live navigable map with curated pins, local tips, and one-click cloning."}
              </p>
            </div>
            <Link
              href="/travelPlans"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-purple-600 hover:text-purple-700 group self-start sm:self-auto"
            >
              {isZh ? "查看全部攻略" : "Browse all guides"}
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          {guidesLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="rounded-3xl bg-white border border-gray-100 overflow-hidden shadow-sm animate-pulse"
                >
                  <div className="h-48 bg-gray-100" />
                  <div className="p-5 space-y-3">
                    <div className="h-5 bg-gray-100 rounded w-2/3" />
                    <div className="h-3.5 bg-gray-100 rounded w-full" />
                    <div className="h-3.5 bg-gray-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : featuredGuides.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredGuides.map((guide) => {
                const priceNum = Number(guide.price || 0);
                const isPaid = Boolean(guide.isPaid) || priceNum > 0;
                const isLockedPaid = isPaid && !guide.isPurchased;
                const cover =
                  guide.coverImgUrl ||
                  buildStaticMapCover(guide.previewCoords, isLockedPaid, guide.coarseCenter);
                return (
                  <Link
                    key={guide.id}
                    href={isLockedPaid ? "/travelPlans" : `/travelPlans/${guide.id}`}
                    className="group rounded-3xl bg-white border border-gray-200/80 hover:border-purple-300 shadow-sm hover:shadow-[0_18px_40px_rgba(124,58,237,0.12)] transition-all duration-300 hover:-translate-y-1 overflow-hidden flex flex-col"
                  >
                    <div className="relative h-48 bg-gradient-to-br from-[#0f1024] via-purple-950 to-slate-900 overflow-hidden">
                      {cover ? (
                        <img
                          src={cover}
                          alt={guide.name}
                          className={cn(
                            "w-full h-full object-cover transition-transform duration-500",
                            isLockedPaid
                              ? "blur-md scale-110 brightness-50"
                              : "group-hover:scale-105"
                          )}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-purple-400">
                          <MapPin className="w-10 h-10 opacity-40" />
                        </div>
                      )}

                      {isLockedPaid ? (
                        <div className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px] flex flex-col items-center justify-center gap-1.5 z-10">
                          <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(168,85,247,0.45)] ring-2 ring-amber-300/60">
                            <img
                              src="/images/paid-lock.jpg"
                              alt="Locked paid guide"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-black/65 border border-white/15 text-[11px] font-bold text-amber-200">
                            {isZh ? "付费解锁 · 支付后查看" : "Pay to Unlock"}
                          </span>
                        </div>
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                      )}

                      {/* Price badge */}
                      <span
                        className={cn(
                          "absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full text-xs font-bold shadow-sm backdrop-blur-md",
                          isPaid
                            ? "bg-gradient-to-r from-amber-500 to-pink-500 text-white"
                            : "bg-emerald-500/90 text-white"
                        )}
                      >
                        {isPaid
                          ? `¥${priceNum.toFixed(priceNum % 1 === 0 ? 0 : 2)}`
                          : isZh
                          ? "免费"
                          : "FREE"}
                      </span>

                      {/* Bottom map stats */}
                      <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between text-white text-xs">
                        <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-sm font-medium">
                          {guide.days || 1} {isZh ? "天" : "d"} · {guide.places || 0}{" "}
                          {isZh ? "站" : "stops"}
                        </span>
                        <span className="inline-flex items-center gap-2.5 text-white/90">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            {guide.views || 0}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5" />
                            {guide.favoritesCount || 0}
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      <h3 className="text-base font-bold text-gray-900 group-hover:text-purple-700 transition-colors line-clamp-1">
                        {guide.name}
                      </h3>
                      <p className="text-xs text-gray-500 mt-1.5 line-clamp-2 flex-1 leading-relaxed">
                        {guide.description ||
                          (isZh ? "点击查看完整地图路线、景点贴士与导航" : "Open full map, tips & live navigation")}
                      </p>
                      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                        <span className="text-gray-500 truncate">
                          {guide.authorName || "PlanPinGo Creator"}
                        </span>
                        <span
                          className={cn(
                            "font-semibold inline-flex items-center gap-0.5",
                            isLockedPaid ? "text-amber-600" : "text-purple-600"
                          )}
                        >
                          {isLockedPaid
                            ? isZh
                              ? "前往解锁"
                              : "Unlock"
                            : isZh
                            ? "打开地图"
                            : "Open Map"}
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-purple-200 bg-purple-50/40 p-10 text-center">
              <p className="text-sm text-gray-600 mb-4">
                {isZh ? "还没有公开攻略，成为第一个发布路线地图的创作者吧！" : "Be the first creator to publish a map guide!"}
              </p>
              <Link href="/createTravelPlan?ai=true">
                <Button className="rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white border-0">
                  <Sparkles className="w-4 h-4 mr-1.5" />
                  {isZh ? "立即用 AI 创作第一份攻略" : "Create First Guide with AI"}
                </Button>
              </Link>
            </div>
          )}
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
              "radial-gradient(ellipse 60% 45% at 50% 0%, rgba(124,58,237,0.2), transparent 65%)",
          }}
        />
        <div className="relative z-10 max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300 bg-cyan-500/10 border border-cyan-400/20 px-3 py-1 rounded-full mb-3">
              <Layers className="w-3.5 h-3.5" />
              {isZh ? "四大核心黑科技" : "Built Different"}
            </span>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight">
              {isZh ? "不只是画路线，而是全程同行" : "From First Idea to Final Step"}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
            {/* Bento 1 (Wide): Dual-Engine Global AI */}
            <SpotlightCard className="md:col-span-4 p-6 sm:p-8 flex flex-col justify-between">
              <div className="max-w-lg">
                <div className="w-11 h-11 rounded-2xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center text-purple-300 mb-4">
                  <Globe2 className="w-5 h-5" />
                </div>
                <h3 className="text-xl sm:text-2xl font-bold mb-2">
                  {isZh ? "国内 + 全球双引擎 AI 规划" : "Global + China Dual-Engine AI"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "自动识别国内外目的地：中国行程调用高德精准 POI 与地铁换乘，海外行程自动切换全球 OSM/OSRM 路网；支持直接丢小红书攻略截图，秒级生成可交互地图。"
                    : "Automatically routes China trips through Amap precision geocoding and worldwide destinations through global OSM/OSRM. Drop a screenshot or type a prompt to build a map in seconds."}
                </p>
              </div>
              {/* Micro Visual Pipeline */}
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { icon: "💬", title: isZh ? "文字 / 截图" : "Text / Photo", sub: isZh ? "粘贴攻略即识别" : "Instant parse" },
                  { icon: "🇨🇳", title: isZh ? "高德国内引擎" : "China Engine", sub: isZh ? "中文 POI + 公交" : "POI + Transit" },
                  { icon: "🌍", title: isZh ? "全球海外引擎" : "Global Engine", sub: isZh ? "欧美日韩精准落点" : "US/EU/JP Ready" },
                  { icon: "⚡", title: isZh ? "智能顺路优化" : "TSP Optimize", sub: isZh ? "一键重排不走回头路" : "Zero backtrack" },
                ].map((node) => (
                  <div
                    key={node.title}
                    className="rounded-2xl bg-white/[0.04] border border-white/10 p-3"
                  >
                    <div className="text-lg mb-1">{node.icon}</div>
                    <div className="text-xs font-bold text-white">{node.title}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{node.sub}</div>
                  </div>
                ))}
              </div>
            </SpotlightCard>

            {/* Bento 2: 3D In-App Voice Navigation */}
            <SpotlightCard className="md:col-span-2 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 mb-4">
                  <Compass className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold mb-2">
                  {isZh ? "网页内 3D 实时导航" : "3D In-App Navigation"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "第三人称 60° 倾斜视角、手机罗盘实时旋转、Web 语音播报与地铁站上下车标点，不用跳出网页。"
                    : "Third-person 60° tilted camera, live phone compass rotation, voice guidance, and transit station pins right in your browser."}
                </p>
              </div>
              {/* Mini 3D Nav HUD Visual */}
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
                {/* Animated Voice Bars */}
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

            {/* Bento 3: Composite Spot Card & Overview Share */}
            <SpotlightCard className="md:col-span-2 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-pink-500/15 border border-pink-400/30 flex items-center justify-center text-pink-300 mb-4">
                  <Share2 className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold mb-2">
                  {isZh ? "复合攻略卡片 & 总览分享" : "Rich Cards & 1-Click Share"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "每个标点都支持多图画廊、门票预约、入口贴士与避坑指南；分享链接自带全程多天总览，好友一键克隆。"
                    : "Attach photo galleries, tickets, entrances, and insider tips to every pin. Share a full multi-day overview that friends can fork in one click."}
                </p>
              </div>
              <div className="mt-6 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {isZh ? "宽窄巷子 · 深度攻略" : "Kuanzhai Alley"}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300">
                    {isZh ? "必打卡" : "Must-See"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/15 text-amber-300">
                    <Ticket className="w-3 h-3" /> {isZh ? "免费开放" : "Free Entry"}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-400/15 text-purple-300">
                    {isZh ? "建议 2 小时" : "2 hrs"}
                  </span>
                </div>
              </div>
            </SpotlightCard>

            {/* Bento 4 (Wide): Creator Monetization Marketplace */}
            <SpotlightCard className="md:col-span-4 p-6 sm:p-8 flex flex-col justify-between">
              <div className="max-w-lg">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 mb-4">
                  <Coins className="w-5 h-5" />
                </div>
                <h3 className="text-xl sm:text-2xl font-bold mb-2">
                  {isZh ? "创作者攻略变现闭环" : "Monetize Your Curated Maps"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "把你踩过坑、实地走通的旅行地图打包上架。付费攻略全程加密模糊锁定 + Creem 全球在线自动解锁（创作者得 90%，平台服务费 10%），同时支持赞赏码与一键兑换码。"
                    : "Package your field-tested travel maps with full paywall protection and automated Creem global checkout (90% creator payout, 10% platform fee), plus creator QR tips and instant redeem codes."}
                </p>
              </div>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { icon: CreditCard, label: isZh ? "Creem 全球自动收款" : "Creem Global Checkout", accent: "text-purple-300" },
                  { icon: QrCode, label: isZh ? "微信 / 支付宝赞赏码" : "Creator QR Tips", accent: "text-emerald-300" },
                  { icon: KeyRound, label: isZh ? "批量生成兑换码" : "Redeem Code Studio", accent: "text-amber-300" },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.label}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center gap-3"
                    >
                      <Icon className={cn("w-5 h-5 flex-shrink-0", m.accent)} />
                      <span className="text-xs font-semibold text-gray-100">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          5. CREATOR LAUNCHPAD CTA BANNER
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="relative rounded-[32px] overflow-hidden bg-[#0a0c1a] text-white p-8 sm:p-14 text-center shadow-2xl">
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 20% 20%, rgba(168,85,247,0.35), transparent 55%), radial-gradient(circle at 80% 80%, rgba(236,72,153,0.3), transparent 55%)",
              }}
            />
            <div className="relative z-10 max-w-2xl mx-auto space-y-5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 bg-amber-400/15 border border-amber-300/25 px-3 py-1 rounded-full">
                <Sparkles className="w-3.5 h-3.5" />
                {isZh ? "开启你的下一段旅程" : "Start Your Next Journey"}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {isZh ? "现在就用 AI 画出你的第一张地图" : "Build Your First Interactive Map Today"}
              </h2>
              <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
                {isZh
                  ? "无论是自用规划、分享给同行伙伴，还是成为旅行地图创作者赚取收益，PlanPinGo 免费为你敞开。"
                  : "Plan solo trips, share live routes with friends, or earn as a travel map creator — start free on PlanPinGo."}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link href="/createTravelPlan?ai=true" className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto rounded-2xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 font-bold px-8 h-12 shadow-xl"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {isZh ? "立即体验 AI 规划" : "Try AI Planner Free"}
                  </Button>
                </Link>
                <Link href="/creator" className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto rounded-2xl border-white/20 bg-white/[0.06] text-white hover:bg-white/15 hover:text-white font-semibold px-8 h-12"
                  >
                    {isZh ? "进入创作者中心" : "Creator Studio"}
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          6. CLEAN MODERN FOOTER
      ═══════════════════════════════════════════════════════════════════════ */}
      <footer className="border-t border-gray-100 bg-slate-50/70 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-gray-500">
          <div className="flex items-center gap-2">
            <span className="font-black text-base text-gray-900">
              Plan<span className="bg-gradient-to-r from-purple-600 to-pink-500 bg-clip-text text-transparent">Pin</span>Go
            </span>
            <span className="text-gray-300">·</span>
            <span>{isZh ? "AI 3D 交互旅行地图平台" : "AI 3D Interactive Travel Maps"}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-medium">
            <Link href="/travelPlans" className="hover:text-purple-600 transition-colors">
              {isZh ? "攻略市场" : "Marketplace"}
            </Link>
            <Link href="/createTravelPlan?ai=true" className="hover:text-purple-600 transition-colors">
              {isZh ? "AI 规划" : "AI Planner"}
            </Link>
            <Link href="/creator" className="hover:text-purple-600 transition-colors">
              {isZh ? "创作者中心" : "Creator Studio"}
            </Link>
            <a
              href="mailto:l2025y@foxmail.com"
              className="hover:text-purple-600 transition-colors"
            >
              l2025y@foxmail.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
