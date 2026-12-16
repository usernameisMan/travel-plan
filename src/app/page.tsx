"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { Poppins } from "next/font/google";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  ArrowRight,
  Compass,
  Globe2,
  MapPin,
  Navigation,
  Share2,
  Layers,
  Ticket,
  KeyRound,
  Smartphone,
  Volume2,
  Send,
  Camera,
  Train,
  Lock,
  Download,
  ShieldCheck,
  CheckCircle2,
  FileSpreadsheet,
  Zap,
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
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("home") !== "1") {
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
    const code = redeemInput.trim().toUpperCase();
    if (code) {
      router.push(`/redeem?code=${encodeURIComponent(code)}`);
    } else {
      router.push("/redeem");
    }
  };

  const presetChips = isZh
    ? [
        { flag: "🇨🇳", label: "成都3日美食慢游", prompt: "帮我规划一个成都3日美食慢游行程" },
        { flag: "🇺🇸", label: "洛杉矶5日海岸自驾", prompt: "帮我规划一个美国洛杉矶5日自驾攻略" },
        { flag: "🇯🇵", label: "东京经典4日暴走", prompt: "帮我规划一个日本东京经典4日游" },
        { flag: "📸", label: "攻略截图转 3D 地图", prompt: "" },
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
        { icon: Camera, text: "旅行截图一键识别生成交互地图" },
        { icon: Lock, text: "凭码解锁（Code-Gated）加密权限控制" },
        { icon: KeyRound, text: "批量生成高熵短码 · 一键导出 TXT / CSV" },
        { icon: Smartphone, text: "户外 GPS 快捷标记 + PWA 桌面级体验" },
      ]
    : [
        { icon: Globe2, text: "Dual-Engine Global & China Geocoding" },
        { icon: Compass, text: "In-App 3D Voice Navigation + Live Compass" },
        { icon: Train, text: "Multi-Segment Metro & Bus Transfer Routing" },
        { icon: Camera, text: "Turn Travel Screenshots into Live Maps" },
        { icon: Lock, text: "Code-Gated Private Map Access Control" },
        { icon: KeyRound, text: "Batch Access Codes · 1-Click TXT / CSV Export" },
        { icon: Smartphone, text: "Live GPS Quick Pins & PWA App Experience" },
      ];

  const codeGatedSteps = isZh
    ? [
        {
          step: "01",
          icon: Lock,
          accent: "from-purple-500 to-indigo-500",
          badge: "权限锁定",
          title: "创作者创作与加密锁内容",
          desc: "在 PlanPinGo 制作含多图、门票预约、避坑贴士与 3D 导航的交互式旅行计划，将访问权限设为「凭码解锁（Code-Gated）」，未授权状态零坐标外泄。",
        },
        {
          step: "02",
          icon: KeyRound,
          accent: "from-pink-500 to-purple-500",
          badge: "批量生码",
          title: "购买生码额度与批量导出",
          desc: "购入官方 SaaS 生码额度包后，在管理页输入数量（如 10 个），系统扣减 10 点额度，瞬间生成 10 个高熵防伪短码（如 PPG-8K4M-9X2P），支持单条复制或导出 TXT/CSV。",
        },
        {
          step: "03",
          icon: Share2,
          accent: "from-amber-500 to-pink-500",
          badge: "自由分发",
          title: "创作者全渠道自主交付",
          desc: "创作者可将导出的短码放进自己的小红书店铺、闲鱼、微信私域、Gumroad 或 Patreon 自动发货。PlanPinGo 仅提供地图 SaaS 工具，不设站内集市、不介入第三方交易结算。",
        },
        {
          step: "04",
          icon: ShieldCheck,
          accent: "from-emerald-500 to-cyan-500",
          badge: "永久绑定",
          title: "读者回站核销与账号绑定",
          desc: "读者拿到解锁码后访问 planpingo.site/redeem，登录账号并输入短码 → 该码立即永久作废 → 完整交互地图永久绑定至该账号下，随时开启 3D 导航。",
        },
      ]
    : [
        {
          step: "01",
          icon: Lock,
          accent: "from-purple-500 to-indigo-500",
          badge: "Code-Gated",
          title: "Author & Lock Your Interactive Map",
          desc: "Build rich 3D travel maps with photo galleries, transit routes, and insider tips on PlanPinGo, then set access permission to Code-Gated with zero coordinate leakage.",
        },
        {
          step: "02",
          icon: KeyRound,
          accent: "from-pink-500 to-purple-500",
          badge: "Batch Generate",
          title: "Redeem Quota & Mint High-Entropy Codes",
          desc: "Purchase an official SaaS Credit Pack, enter a batch size (e.g. 10), deduct 10 credits, and instantly mint 10 unique codes (e.g. PPG-8K4M-9X2P) with 1-click TXT/CSV export.",
        },
        {
          step: "03",
          icon: Share2,
          accent: "from-amber-500 to-pink-500",
          badge: "Distribute Anywhere",
          title: "Deliver via Your Own Channels",
          desc: "Load exported codes into your own Gumroad, Patreon, newsletter, or social storefront for automated delivery. PlanPinGo is a software tool and never handles payments between you and your audience.",
        },
        {
          step: "04",
          icon: ShieldCheck,
          accent: "from-emerald-500 to-cyan-500",
          badge: "Permanent Bind",
          title: "One-Time Redemption at /redeem",
          desc: "Recipients visit planpingo.site/redeem, sign in, and enter their code → the code is permanently burned → the interactive map is permanently bound to their account.",
        },
      ];

  const creditPacks = isZh
    ? [
        {
          name: "个人探索版",
          tag: "免费创作",
          credits: "免费",
          price: "¥0",
          usdApprox: "$0.00",
          sub: "个人出行规划与完全免费公开分享",
          highlight: false,
          features: [
            "AI 国内 + 全球双引擎路线规划",
            "网页内 3D 实时语音导航与罗盘跟随",
            "户外 GPS 快捷标记随手采集",
            "发布彻底免费公开路线或私密保存",
          ],
          ctaText: "免费开始创作",
          ctaHref: "/createTravelPlan?ai=true",
        },
        {
          name: "短期 1 日分享码",
          tag: "24 小时有效期 · 基准 CNY",
          credits: "¥5 / 个",
          price: "¥5",
          usdApprox: "≈ $0.69",
          sub: "对方兑换后 24 小时内畅享完整地图与 3D 导航（支持按 2/10/50 个购入）",
          highlight: false,
          features: [
            "每个短码消耗 1 点「1日码额度」",
            "以人民币计价，结账时折算为美元",
            "支持一键导出 TXT / CSV 批量卡密",
            "一码一用，核销起倒计时 24 小时",
          ],
          ctaText: "购入 1 日码额度",
          ctaHref: "/creator",
        },
        {
          name: "永久解锁卡",
          tag: "永久绑定 · 最受欢迎",
          credits: "¥29.9 / 个",
          price: "¥29.9",
          usdApprox: "≈ $4.15",
          sub: "对方兑换后永久绑定至个人账号，随时查看、导航与克隆（支持 1/5/20 个）",
          highlight: true,
          features: [
            "每个短码消耗 1 点「永久卡额度」",
            "开启「凭码解锁（Code-Gated）」零泄露锁图",
            "兑换后该码作废，路线永久绑定对方账号",
            "支持自由留联系方式，0% 平台抽成",
          ],
          ctaText: "前往生码工作台",
          ctaHref: "/creator",
        },
      ]
    : [
        {
          name: "Personal Explorer",
          tag: "Free Forever",
          credits: "Free",
          price: "¥0",
          usdApprox: "$0.00",
          sub: "Solo travel planning & free public route sharing",
          highlight: false,
          features: [
            "Dual-engine Global & China AI route planner",
            "In-browser 3D voice navigation & live compass",
            "Live GPS Quick Pins for field capture",
            "Publish completely free routes or keep private",
          ],
          ctaText: "Start Free",
          ctaHref: "/createTravelPlan?ai=true",
        },
        {
          name: "1-Day Pass Code",
          tag: "24h Access · CNY Base",
          credits: "¥5 / code",
          price: "$0.69",
          usdApprox: "¥5.00 CNY",
          sub: "Grants 24-hour full map & 3D navigation upon redemption (2/10/50 packs)",
          highlight: false,
          features: [
            "1 credit = 1 single-use 24-hour pass code",
            "Priced in CNY, charged in USD equivalent",
            "1-click TXT / CSV batch key export",
            "Burns on redeem; 24h access timer starts",
          ],
          ctaText: "Get 1-Day Credits",
          ctaHref: "/creator",
        },
        {
          name: "Permanent Pass Code",
          tag: "Forever Bound · Popular",
          credits: "¥29.9 / code",
          price: "$4.15",
          usdApprox: "¥29.90 CNY",
          sub: "Permanently binds full interactive map to recipient's account (1/5/20 packs)",
          highlight: true,
          features: [
            "1 credit = 1 permanent Code-Gated unlock key",
            "Zero-leak blurred lock until code redemption",
            "Burns on use & binds permanently to buyer",
            "Show creator contact on route cards · 0% fee",
          ],
          ctaText: "Open Code Studio",
          ctaHref: "/creator",
        },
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
                    ? "AI 全球 3D 地图工具 · 实时导航 · 凭码解锁分发"
                    : "AI 3D Travel Map SaaS · Live Nav · Code-Gated Sharing"}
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
                  ? "告诉 AI 想去哪儿或导入攻略截图，自动完成国内/海外精准打点、路线耗时与换乘规划。出发时直接在网页开启 3D 语音导航；创作者还可将路线设为「凭码解锁」，批量生成专属解锁短码。"
                  : "Describe any trip or drop a screenshot. PlanPinGo plots verified pins worldwide, builds routes, guides you with 3D voice navigation, and lets creators lock & share routes via one-time access codes."}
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

              {/* Secondary Actions: Direct Redeem Entry + Free Map Editor */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/redeem">
                  <Button
                    size="lg"
                    className="rounded-2xl bg-white text-gray-950 hover:bg-purple-50 font-bold px-6 h-12 shadow-xl"
                  >
                    <KeyRound className="w-4 h-4 mr-2 text-purple-600" />
                    {isZh ? "输入兑换码解锁路线" : "Redeem Access Code"}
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
          3. CODE-GATED 4-STEP WORKFLOW + INSTANT /REDEEM ENTRY BAR
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 via-white to-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full mb-3">
                <KeyRound className="w-3.5 h-3.5" />
                {isZh ? "Code-Gated · 凭码解锁技术体系" : "Code-Gated Map Delivery Workflow"}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-gray-900 tracking-tight">
                {isZh
                  ? "一次生码，全渠道自由分发与核销"
                  : "Lock, Mint Access Codes, Deliver Anywhere"}
              </h2>
              <p className="text-gray-500 text-sm sm:text-base mt-2 max-w-2xl leading-relaxed">
                {isZh
                  ? "PlanPinGo 是纯粹的交互式旅行地图 SaaS 创作与权限管理工具：创作者消耗生码额度批量导出高熵短码，读者在 /redeem 凭码一键核销并永久绑定至个人账号。"
                  : "PlanPinGo is a pure SaaS map authoring and access-code platform: creators use code credits to batch-export one-time short codes, and readers redeem them at /redeem for permanent account access."}
              </p>
            </div>

            {/* Quick Redeem Box pointing straight to /redeem */}
            <form
              onSubmit={handleGoRedeem}
              className="w-full lg:w-auto flex items-center gap-2 bg-white p-2 rounded-2xl border border-purple-200 shadow-sm"
            >
              <KeyRound className="w-4 h-4 text-purple-600 ml-2 flex-shrink-0" />
              <input
                type="text"
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                placeholder={isZh ? "输入解锁码，如 PPG-8K4M-9X2P" : "Enter code e.g. PPG-8K4M-9X2P"}
                className="flex-1 lg:w-60 text-xs sm:text-sm font-mono uppercase tracking-wider text-gray-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-gray-400 focus:outline-none px-1 py-1.5"
              />
              <Button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 hover:from-purple-700 hover:to-pink-600 text-white border-0 text-xs font-bold px-4 h-9 flex-shrink-0"
              >
                {isZh ? "立即兑换" : "Redeem"}
              </Button>
            </form>
          </div>

          {/* 4-Step Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {codeGatedSteps.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="group relative rounded-3xl bg-white border border-gray-200/80 hover:border-purple-300 p-6 shadow-sm hover:shadow-[0_18px_40px_rgba(124,58,237,0.10)] transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-5">
                      <div
                        className={cn(
                          "w-11 h-11 rounded-2xl bg-gradient-to-br text-white flex items-center justify-center shadow-md",
                          item.accent
                        )}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                        STEP {item.step} · {item.badge}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-gray-900 mb-2">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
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
              {isZh ? "四大核心引擎" : "Built Different"}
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
                    ? "自动识别国内外目的地：中国行程调用高德精准 POI 与地铁换乘，海外行程自动切换全球 OSM/OSRM 路网；支持直接导入旅行笔记截图，秒级生成可交互地图。"
                    : "Automatically routes China trips through Amap precision geocoding and worldwide destinations through global OSM/OSRM. Drop a screenshot or type a prompt to build a map in seconds."}
                </p>
              </div>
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
                  {isZh ? "复合攻略卡 & GPS 快捷标记" : "Rich Cards & GPS Quick Pins"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "旅途中点击「快捷标记」即可按实时 GPS 记录机位与贴士；每个标点支持多图画廊、门票预约、入口交通与避坑指南。"
                    : "Capture live GPS spots on the go with Quick Pins. Attach photo galleries, ticket info, entrance tips, and pitfalls to every stop."}
                </p>
              </div>
              <div className="mt-6 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {isZh ? "宽窄巷子 · 实地踩点" : "Kuanzhai Alley"}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300">
                    {isZh ? "GPS 已采集" : "GPS Pinned"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/15 text-amber-300">
                    <Ticket className="w-3 h-3" /> {isZh ? "免门票直入" : "Free Entry"}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-400/15 text-purple-300">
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
                  {isZh ? "凭码解锁与高熵短码生码引擎" : "Code-Gated Access & Batch Code Engine"}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {isZh
                    ? "专为旅行博主与路线定制师打造的 SaaS 分发工具：将私藏地图设为「凭码解锁」，消耗额度秒级生成高熵一次性短码（如 PPG-8K4M-9X2P），一键导出 TXT/CSV 放入自有渠道发货，读者回站核销即永久绑定。"
                    : "Built for travel creators and trip designers: lock private maps as Code-Gated, use credits to batch-mint one-time high-entropy codes (e.g. PPG-8K4M-9X2P), export TXT/CSV for your own channels, and bind permanently upon redemption."}
                </p>
              </div>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    icon: Lock,
                    label: isZh ? "Code-Gated 零泄露锁图" : "Code-Gated Map Lock",
                    sub: "PPG-8K4M-9X2P",
                    accent: "text-purple-300",
                  },
                  {
                    icon: FileSpreadsheet,
                    label: isZh ? "一键导出 TXT / CSV" : "1-Click TXT / CSV Export",
                    sub: isZh ? "适配全平台自动发卡" : "Auto-delivery ready",
                    accent: "text-amber-300",
                  },
                  {
                    icon: Download,
                    label: isZh ? "一码一核销 · 永久绑定" : "Single-Use · Forever Bound",
                    sub: "planpingo.site/redeem",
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
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-100/80 px-3 py-1 rounded-full mb-3">
              <Zap className="w-3.5 h-3.5" />
              {isZh ? "官方 SaaS 工具生码额度包" : "1st-Party SaaS Code Credit Packs"}
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-gray-900 tracking-tight">
              {isZh ? "个人创作免费，按需购买生码额度" : "Free to Create, Pay Only for Code Quota"}
            </h2>
            <p className="text-sm sm:text-base text-gray-500 mt-2">
              {isZh
                ? "一次性购买官方软件生码额度，永久有效不过期；平台不收取任何分成或手续费。"
                : "One-time purchase for PlanPinGo software code-generation credits. Credits never expire, with 0% commission."}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {creditPacks.map((pack) => (
              <div
                key={pack.name}
                className={cn(
                  "rounded-3xl p-6 sm:p-8 flex flex-col justify-between transition-all",
                  pack.highlight
                    ? "bg-[#0b0e1f] text-white border-2 border-purple-500 shadow-[0_20px_50px_rgba(124,58,237,0.22)]"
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
                          ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white"
                          : "bg-purple-50 text-purple-700"
                      )}
                    >
                      {pack.tag}
                    </span>
                  </div>

                  <div className="flex items-baseline flex-wrap gap-2 mb-1">
                    <span className="text-3xl sm:text-4xl font-black">{pack.price}</span>
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        pack.highlight ? "text-purple-300" : "text-purple-600"
                      )}
                    >
                      · {pack.usdApprox} · {pack.credits}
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
                            pack.highlight ? "text-emerald-400" : "text-purple-600"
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
                        ? "bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 shadow-lg"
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
                  ? "无论是自用出游导航、免费分享给同行好友，还是用「凭码解锁」向读者交付定制路线，立即在 PlanPinGo 开启创作。"
                  : "Plan personal trips with 3D navigation, share free links with friends, or deliver Code-Gated custom routes to your audience on PlanPinGo."}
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
                <Link href="/redeem" className="w-full sm:w-auto">
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto rounded-2xl border-white/20 bg-white/[0.06] text-white hover:bg-white/15 hover:text-white font-semibold px-8 h-12"
                  >
                    <KeyRound className="w-4 h-4 mr-2 text-amber-300" />
                    {isZh ? "凭兑换码解锁路线" : "Redeem Access Code"}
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
            <span className="font-black text-base text-gray-900">
              Plan<span className="bg-gradient-to-r from-purple-600 to-pink-500 bg-clip-text text-transparent">Pin</span>Go
            </span>
            <span className="text-gray-300">·</span>
            <span>{isZh ? "AI 3D 交互旅行地图 SaaS 工具" : "AI 3D Interactive Travel Map SaaS"}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-medium">
            <Link href="/travelPlans" className="hover:text-purple-600 transition-colors">
              {isZh ? "精选路线广场" : "Explore Routes"}
            </Link>
            <Link href="/createTravelPlan?ai=true" className="hover:text-purple-600 transition-colors">
              {isZh ? "AI 地图规划" : "AI Map Planner"}
            </Link>
            <Link href="/redeem" className="hover:text-purple-600 transition-colors">
              {isZh ? "兑换码解锁" : "Redeem Code"}
            </Link>
            <Link href="/creator" className="hover:text-purple-600 transition-colors">
              {isZh ? "生码工作台" : "Code Studio"}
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
