"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth0 } from "@auth0/auth0-react";
import { cn } from "@/lib/utils";
import { http } from "@/lib/http";
import { isHomeRequested } from "@/lib/appLoading";
import { getRedeemEntryHref } from "@/lib/redeem";
import type { CreditStore } from "@/lib/credits";
import { startLogin } from "@/lib/startLogin";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { translations } from "@/lib/i18n";
import type { RouteCardData } from "@/components/RouteCard";
import { DaySample } from "@/components/home/DaySample";
import { HomeHeader } from "@/components/home/HomeHeader";
import { INK, InkDefs, PinMark } from "@/components/home/InkDefs";
import { MakeRouteSteps } from "@/components/home/MakeRouteSteps";
import { PaperStamp } from "@/components/home/PaperStamp";
import { CREDITS_PATH, PriceCard } from "@/components/home/PriceCard";
import { RealRoutes } from "@/components/home/RealRoutes";
import { RedeemCard } from "@/components/home/RedeemCard";
import { SellingSteps } from "@/components/home/SellingSteps";
import { StartRouteForm, type ExampleChip } from "@/components/home/StartRouteForm";
import { useHomeMotion } from "@/components/home/useHomeMotion";
import s from "@/components/home/home.module.css";

const START_ROUTE_PATH = "/createTravelPlan";

// The editor only pre-fills the AI box with the prompt and points at it; the user opens the panel
const getStartRouteHref = (prompt?: string) => {
  const q = prompt?.trim();
  return q ? `${START_ROUTE_PATH}?prompt=${encodeURIComponent(q)}` : START_ROUTE_PATH;
};

const CHIPS: Record<"zh" | "en", ExampleChip[]> = {
  zh: [
    { label: "成都 3 日美食", prompt: "帮我规划一个成都3日美食慢游行程" },
    { label: "洛杉矶 5 日自驾", prompt: "帮我规划一个美国洛杉矶5日自驾攻略" },
    { label: "东京 4 日经典", prompt: "帮我规划一个日本东京经典4日游" },
  ],
  en: [
    { label: "Tokyo in 4 days", prompt: "Plan a 4-day classic Tokyo trip" },
    { label: "LA road trip", prompt: "Plan a 5-day Los Angeles road trip" },
    { label: "Paris art & cafés", prompt: "Plan a 3-day Paris art & cafe trip" },
  ],
};

/** The ink pad, its lid and a carved stamp: the still life under the hero copy */
function ToolsStillLife() {
  return (
    <svg viewBox="0 0 262 122" data-par="hero:-.06" aria-hidden="true">
      <ellipse cx="78" cy="106" rx="70" ry="8" fill="rgba(58,53,50,.08)" />
      <rect x="14" y="58" width="128" height="44" rx="12" fill="#FFFDF9" stroke="#3A3532" strokeWidth="2.4" />
      <rect x="24" y="64" width="108" height="24" rx="8" fill="#F2836B" opacity=".9" />
      <path d="M34 70h40M34 76h62M34 82h30" stroke="#FFFDF9" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      <path d="M8 58 L26 18 Q30 12 37 13 L146 26 Q152 28 150 34 L144 54" fill="#DCEFE5" stroke="#3A3532" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M34 26 L138 37" stroke="#3FAF8F" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="196" cy="108" rx="24" ry="5" fill="rgba(58,53,50,.1)" />
      <circle cx="196" cy="34" r="11" fill="#E9C08E" stroke="#3A3532" strokeWidth="2.4" />
      <rect x="190" y="44" width="12" height="16" rx="3" fill="#E9C08E" stroke="#3A3532" strokeWidth="2.4" />
      <rect x="176" y="60" width="40" height="34" rx="7" fill="#F2D3A8" stroke="#3A3532" strokeWidth="2.4" />
      <rect x="178" y="94" width="36" height="10" rx="2.5" fill="#3FAF8F" stroke="#3A3532" strokeWidth="2" />
      <path d="M186 70h20M186 78h12" stroke="#3A3532" strokeWidth="1.6" strokeLinecap="round" opacity=".45" />
      <path d="M226 112 L254 64" stroke="#3A3532" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="238" y="30" width="12" height="40" rx="6" transform="rotate(30 244 50)" fill="#5B9BD5" stroke="#3A3532" strokeWidth="2.4" />
    </svg>
  );
}

export default function Home() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, loginWithRedirect, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const signedOut = !authLoading && !isAuthenticated;

  const [store, setStore] = useState<CreditStore | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [routes, setRoutes] = useState<RouteCardData[] | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const armed = useHomeMotion(rootRef, [routes]);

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

  // Signed-out visitors go straight to sign-in and come back to the editor with what they typed
  const startRoute = (prompt: string) => {
    const target = getStartRouteHref(prompt);
    if (signedOut) {
      startLogin(loginWithRedirect, { returnTo: target, language });
      return;
    }
    router.push(target);
  };

  // Signed-out visitors create an account first and come back to the credits page
  const signUpForCredits = () => startLogin(loginWithRedirect, { returnTo: CREDITS_PATH, language, signUp: true });

  const freeChats = isZh ? "每天 3 次免费 AI 对话。" : "3 free AI chats a day.";
  const signInNote = signedOut ? (isZh ? "开始前需要先登录，你写的内容会保留。" : " You'll sign in first; what you typed is kept.") : "";

  return (
    <div ref={rootRef} className={cn(s.home, armed && s.armed)}>
      <InkDefs />
      <HomeHeader />

      {/* ── First sheet: the AI line on the left, one sample day as carved stamps on the right ── */}
      <section className={s.hero} aria-labelledby="home-h1">
        <div data-paper className={cn(s.paper, s.sheet)}>
          <div data-imps className={s.imps} aria-hidden="true" />
          <span className={cn(s.washi, s.stripe, s.w1)} data-par="hero:.05" aria-hidden="true" />
          <span className={cn(s.washi, s.dots, s.w2)} data-par="hero:-.04" aria-hidden="true" />

          <div className={s.left}>
            <h1 id="home-h1" className={s.headline}>
              {isZh ? (
                <>
                  <span>把你走过的路线，</span>
                  <span>
                    做成能<mark>跟着走</mark>的地图
                  </span>
                </>
              ) : (
                <>
                  <span>Turn the trips you know</span>
                  <span>
                    into maps people <mark>follow</mark>
                  </span>
                </>
              )}
            </h1>
            <p className={s.sub}>
              {isZh
                ? "AI 先把地点标上地图、排好每天怎么走，你补上照片和心得；出门跟着导航走，拿手的路线还能凭码卖给读者。"
                : "AI pins the places and orders each day, then you add photos and tips. Follow it on your phone, and sell access to your best routes."}
            </p>

            <StartRouteForm
              id="home-prompt"
              isZh={isZh}
              signedOut={signedOut}
              onStart={startRoute}
              chips={CHIPS[isZh ? "zh" : "en"]}
              footer={
                <>
                  {freeChats}
                  {signInNote}
                  <br />
                  {isZh ? "手里有分享码？去" : "Have a share code? "}
                  <a href="#redeem">{isZh ? "兑换" : "Redeem it"}</a>
                </>
              }
            />

            <div className={s.tools}>
              <ToolsStillLife />
              <p>
                <span className={s.fineOnly}>
                  <b>{isZh ? "在纸上空白处点一下" : "Click any blank bit of paper"}</b>
                  {isZh ? "，会盖下一个小章。" : " to press a little stamp."}
                </span>
                <span className={s.touchOnly}>
                  <b>{isZh ? "轻点纸面空白处" : "Tap blank paper"}</b>
                  {isZh ? "，就能盖一个小章。" : " to press a little stamp."}
                </span>
              </p>
            </div>
          </div>

          <DaySample isZh={isZh} />
        </div>
      </section>

      {/* ── How a route gets made: three index cards on the mat ── */}
      <MakeRouteSteps isZh={isZh} />

      {/* ── How selling works: the copy stays put on the mat while the stamp walks the steps ── */}
      <section className={s.flow} aria-labelledby="flow-h">
        <div className={s.flowIntro}>
          <h2 id="flow-h">{isZh ? "拿手的路线，四步卖给读者" : "Sell the route you know best, in four steps"}</h2>
          <p className={s.lead}>
            {isZh
              ? "路线本身不标价。你用积分生成分享码，在自己的渠道卖，读者拿码来兑换。"
              : "Routes carry no price tag. You make share codes with credits, sell them where your readers are, and readers redeem them here."}
          </p>
          {/* Why a code-gated route beats selling a Word / PDF / Excel file (#192) */}
          <p className={s.protect}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
            <span>{translations[language].protectHomeLine}</span>
          </p>
          <a className={s.flowLink} href="#pricing">
            {isZh ? "先看看码型和价格" : "See codes and prices"}
          </a>
        </div>
        <div data-paper className={cn(s.paper, s.sheet2)}>
          <div data-imps className={s.imps} aria-hidden="true" />
          <span className={cn(s.washi, s.mint, s.w1)} data-par=".06" aria-hidden="true" />
          <span className={cn(s.washi, s.grid, s.w2)} data-par="-.05" aria-hidden="true" />
          <SellingSteps isZh={isZh} />
        </div>
      </section>

      {/* ── Code types and credit packs, then the reader's way in ── */}
      <PriceCard isZh={isZh} store={store} failed={storeFailed} onSignUp={signedOut ? signUpForCredits : undefined} />
      <RedeemCard isZh={isZh} />

      <RealRoutes isZh={isZh} routes={routes} />

      {/* ── Closing: the same line and target as the first sheet ── */}
      <section className={s.closing} data-rv aria-labelledby="close-h">
        <div data-paper className={cn(s.paper, s.sheet3)}>
          <div data-imps className={s.imps} aria-hidden="true" />
          <span className={cn(s.washi, s.dots, s.w1)} data-par=".06" aria-hidden="true" />
          <span className={cn(s.washi, s.stripe, s.w2)} data-par="-.05" aria-hidden="true" />
          <div>
            <h2 id="close-h">
              {isZh ? (
                <>
                  下一条路线，
                  <br />
                  从一句话开始
                </>
              ) : (
                <>
                  Your next route
                  <br />
                  starts with one line
                </>
              )}
            </h2>
            <StartRouteForm
              id="home-prompt-2"
              isZh={isZh}
              signedOut={signedOut}
              onStart={startRoute}
              footer={
                <>
                  {freeChats}
                  {signInNote}
                </>
              }
            />
          </div>
          <div className={s.cr} aria-hidden="true">
            <svg className={s.bigstamp} viewBox="0 0 200 200">
              <defs>
                <path id="ppg-arc-big" d="M 40 104 A 60 60 0 0 1 160 104" />
              </defs>
              <g filter={INK} fill="none" stroke="#F2836B">
                <circle cx="100" cy="100" r="90" strokeWidth="6" />
                <circle cx="100" cy="100" r="78" strokeWidth="1.8" fill="#F2836B" fillOpacity=".07" />
                <text className={s.svgRound} fontSize="13" letterSpacing="4" fill="#F2836B" stroke="none">
                  <textPath href="#ppg-arc-big" startOffset="50%" textAnchor="middle">
                    PLANPINGO
                  </textPath>
                </text>
                <text
                  x="100"
                  y={isZh ? 128 : 122}
                  textAnchor="middle"
                  className={isZh ? s.svgDisplay : s.svgRound}
                  fontSize={isZh ? 40 : 30}
                  letterSpacing={isZh ? 6 : 2}
                  fill="#F2836B"
                  stroke="none"
                >
                  {isZh ? "出发" : "GO"}
                </text>
                <path d="M56 146 q22 10 44 0 q22 -10 44 0" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 8" />
              </g>
            </svg>
            <svg className={s.tin} viewBox="0 0 150 70" data-par="-.07">
              <ellipse cx="75" cy="64" rx="66" ry="5" fill="rgba(58,53,50,.08)" />
              <rect x="8" y="14" width="134" height="46" rx="13" fill="#FFFDF9" stroke="#3A3532" strokeWidth="2.4" />
              <rect x="18" y="21" width="114" height="25" rx="8" fill="#5B9BD5" opacity=".75" />
              <path d="M28 28h40M28 35h60" stroke="#FFFDF9" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
            </svg>
          </div>
        </div>
      </section>

      <footer className={s.foot}>
        <Link className={s.wordmark} href="/" aria-label={isZh ? "PlanPinGo 首页" : "PlanPinGo home"}>
          <PinMark />
          <b>PlanPinGo</b>
        </Link>
        <nav className={s.footNav} aria-label={isZh ? "页脚" : "Footer"}>
          <Link href="/travelPlans">{isZh ? "精选路线" : "Routes"}</Link>
          <Link href={getRedeemEntryHref()}>{isZh ? "兑换分享码" : "Redeem a code"}</Link>
          <Link href="/creator">{isZh ? "分享码管理" : "Access codes"}</Link>
          <Link href="/credits">{isZh ? "购买积分" : "Buy credits"}</Link>
          <a href="mailto:l2025y@foxmail.com">{isZh ? "联系我们" : "Contact"}</a>
        </nav>
        <p>© {new Date().getFullYear()} PlanPinGo</p>
      </footer>

      <PaperStamp />
    </div>
  );
}
