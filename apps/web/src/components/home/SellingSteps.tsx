"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { HandStamp, INK_FINE } from "./InkDefs";
import s from "./home.module.css";

const INKS = ["#3FAF8F", "#F2836B", "#5B9BD5", "#D99A1E"];

interface Step {
  title: [string, string];
  body: [string, string];
  art: ReactNode;
  extra?: (isZh: boolean) => ReactNode;
}

const STEPS: Step[] = [
  {
    title: ["做一条你最拿手的路线", "Make the route you know best"],
    body: [
      "把去过、玩得最好的地方标到地图上，配照片、门票、交通和避坑提醒。AI 可以先起个草稿，你再改。",
      "Put the places you love on a map with photos, tickets, how to get there and what to avoid. AI can draft it first.",
    ],
    art: (
      <>
        <circle cx="56" cy="56" r="50" strokeWidth="4" />
        <circle cx="56" cy="56" r="42" strokeWidth="1.4" fill="currentColor" fillOpacity=".07" />
        <path d="M60 28c-10 0-17 7.5-17 16.5 0 12.5 17 27 17 27s17-14.5 17-27C77 35.5 70 28 60 28z" strokeWidth="3.6" fill="#FFFDF9" />
        <circle cx="60" cy="44" r="5.5" fill="currentColor" stroke="none" />
        <path d="M30 82 q10 -10 22 -6 q10 4 20 -2" strokeWidth="2.6" strokeDasharray="0.1 6" />
        <circle cx="30" cy="82" r="3.4" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    title: ["设成「凭码解锁」，生成分享码", "Make it code-gated and create codes"],
    body: [
      "没有码的人只能看到简介和评价，看不到具体地点。在「分享码管理」用积分生成分享码。",
      "People without a code only see the summary and reviews. Create codes with credits in Access codes.",
    ],
    art: (
      <>
        <rect x="6" y="6" width="100" height="100" rx="22" strokeWidth="4" />
        <rect x="14" y="14" width="84" height="84" rx="15" strokeWidth="1.4" fill="currentColor" fillOpacity=".07" />
        <path d="M42 52v-9a14 14 0 0 1 28 0v9" strokeWidth="3.6" />
        <rect x="34" y="52" width="44" height="34" rx="9" strokeWidth="3.6" fill="#FFFDF9" />
        <circle cx="56" cy="66" r="4.4" fill="currentColor" stroke="none" />
        <path d="M56 69v8" strokeWidth="3.4" />
      </>
    ),
    extra: (isZh) => (
      <span className={s.code}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M2 5.5v-2h12v2a2.5 2.5 0 0 0 0 5v2H2v-2a2.5 2.5 0 0 0 0-5z" />
          <path d="M6 6v4" strokeDasharray="1 2" />
        </svg>
        {isZh ? "示例码 PPG-8K4M-9X2P" : "Sample code PPG-8K4M-9X2P"}
      </span>
    ),
  },
  {
    title: ["价格你定，在自己的渠道卖码", "Set your price, sell where your readers are"],
    body: [
      "小红书、闲鱼、微信或粉丝群都行；钱直接到你手里，PlanPinGo 不经手、不抽成。",
      "Your shop, newsletter or group chat. The money goes straight to you; PlanPinGo never handles it and takes no cut.",
    ],
    art: (
      <>
        <circle cx="56" cy="56" r="50" strokeWidth="4" />
        <circle cx="56" cy="56" r="43" strokeWidth="2" strokeDasharray="0.1 6" />
        <path d="M28 38h36a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7H44l-10 8v-8h-6a7 7 0 0 1-7-7V45a7 7 0 0 1 7-7z" strokeWidth="3.4" fill="#FFFDF9" />
        <circle cx="36" cy="52" r="2.6" fill="currentColor" stroke="none" />
        <circle cx="46" cy="52" r="2.6" fill="currentColor" stroke="none" />
        <circle cx="56" cy="52" r="2.6" fill="currentColor" stroke="none" />
        <path d="M76 50h6a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7h-3v7l-9-7H62" strokeWidth="3.4" />
      </>
    ),
  },
  {
    title: ["读者兑换后跟着走", "Readers redeem and follow along"],
    body: [
      "读者输入你给的码，就能看到完整地图并跟着导航走。每个码只能用一次。",
      "Readers enter your code to open the full map with navigation. Each code works once.",
    ],
    art: (
      <>
        <ellipse cx="56" cy="56" rx="52" ry="46" strokeWidth="4" />
        <ellipse cx="56" cy="56" rx="44" ry="38" strokeWidth="1.4" fill="currentColor" fillOpacity=".08" />
        <path d="M56 26 L74 76 L56 66 L38 76 Z" strokeWidth="3.6" fill="#FFFDF9" />
        <path d="M56 32 L56 64" strokeWidth="2" />
        <path d="M24 88 q8 -4 14 0 M74 88 q8 -4 14 0" strokeWidth="2.4" strokeDasharray="0.1 5" />
      </>
    ),
  },
];

/**
 * The four selling steps as stamps down a dotted trail. While the visitor scrolls, a hand stamp
 * leaves the ink pad, walks the trail in step with the page and inks each step as it lands on it.
 * Reduced motion (and the server render) shows all four inked and the trail fully drawn.
 */
export function SellingSteps({ isZh }: { isZh: boolean }) {
  const L = isZh ? 0 : 1;
  const wrapRef = useRef<HTMLDivElement>(null);
  const pfaceRef = useRef<SVGRectElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const q = <T extends Element>(sel: string) => wrap.querySelector<T>(sel);
    const steps = Array.from(wrap.querySelectorAll<HTMLElement>("[data-step]"));
    const sts = steps.map((el) => el.querySelector<HTMLElement>("[data-st]")!);
    const pInk = q<SVGPathElement>("[data-trail-ink]");
    const pPencil = q<SVGPathElement>("[data-trail-pencil]");
    const pMask = q<SVGPathElement>("[data-trail-mask]");
    const presser = q<HTMLElement>("[data-presser]");
    const pbody = q<SVGSVGElement>("[data-pbody]");
    const pface = pfaceRef.current;
    const inkpad = q<SVGSVGElement>("[data-inkpad]");
    const endmark = q<HTMLElement>("[data-endmark]");
    if (!pInk || !pPencil || !pMask || !presser || !pbody || !pface || !inkpad || !endmark || sts.some((x) => !x)) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = () => window.innerWidth <= 760;
    const T = { knots: [0], samples: [] as Array<[number, number, number]>, total: 0, L: 0, tL: 0, tilt: 0, px: 0, inked: -1, ready: false };

    const layout = () => {
      const wr = wrap.getBoundingClientRect();
      const pts: Array<[number, number]> = [];
      const ir = inkpad.getBoundingClientRect();
      pts.push([ir.left + ir.width / 2 - wr.left, ir.top + ir.height * 0.3 - wr.top]);
      sts.forEach((st) => {
        const r = st.getBoundingClientRect();
        pts.push([r.left + r.width / 2 - wr.left, r.top + r.height / 2 - wr.top]);
      });
      const er = endmark.getBoundingClientRect();
      pts.push([er.left - 44 - wr.left, er.top + er.height / 2 - wr.top]);
      let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      const prefixes: string[] = [];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const dy = (y1 - y0) * 0.55;
        d += ` C${x0.toFixed(1)} ${(y0 + dy).toFixed(1)} ${x1.toFixed(1)} ${(y1 - dy).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
        prefixes.push(d);
      }
      [pInk, pPencil, pMask].forEach((p) => p.setAttribute("d", d));
      // Length at each stamp: measure each prefix on the mask path, then restore it
      T.knots = [0];
      prefixes.forEach((pd) => {
        pMask.setAttribute("d", pd);
        T.knots.push(pMask.getTotalLength());
      });
      pMask.setAttribute("d", d);
      T.total = T.knots[T.knots.length - 1];
      T.samples = [];
      const N = 260;
      for (let i = 0; i <= N; i++) {
        const l = (T.total * i) / N;
        const pt = pInk.getPointAtLength(l);
        T.samples.push([l, pt.x, pt.y]);
      }
      pMask.style.strokeDasharray = `${T.total} ${T.total + 10}`;
      T.ready = true;
    };

    const lengthForY = (y: number) => {
      const S = T.samples;
      if (y <= S[0][2]) return 0;
      if (y >= S[S.length - 1][2]) return T.total;
      let lo = 0;
      let hi = S.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (S[m][2] < y) lo = m;
        else hi = m;
      }
      const a = S[lo];
      const b = S[hi];
      const k = (y - a[2]) / Math.max(0.001, b[2] - a[2]);
      return a[0] + (b[0] - a[0]) * k;
    };

    const inkUpTo = (i: number, animate: boolean) => {
      while (T.inked < i) {
        T.inked++;
        steps[T.inked].classList.add(s.inked);
        if (animate) {
          pbody.classList.remove(s.press);
          void pbody.getBoundingClientRect();
          pbody.classList.add(s.press);
        }
        pface.setAttribute("fill", INKS[Math.min(T.inked + 1, INKS.length - 1)]);
      }
    };

    const draw = () => {
      const len = T.L;
      pMask.style.strokeDashoffset = (T.total - len).toFixed(1);
      const pt = pInk.getPointAtLength(len);
      // Lift between stamps, rest on each one
      let k = 0;
      while (k < T.knots.length - 2 && len > T.knots[k + 1]) k++;
      const a = T.knots[k];
      const b = T.knots[k + 1];
      const f = Math.min(1, Math.max(0, (len - a) / Math.max(1, b - a)));
      const lift = (small() ? 26 : 36) * Math.pow(Math.sin(Math.PI * f), 0.7);
      const vx = pt.x - T.px;
      T.px = pt.x;
      T.tilt += (Math.max(-14, Math.min(14, vx * 1.6)) - T.tilt) * 0.2;
      presser.style.transform = `translate3d(${pt.x.toFixed(1)}px,${(pt.y - lift).toFixed(1)}px,0) rotate(${T.tilt.toFixed(2)}deg)`;
      for (let i = sts.length - 1; i >= 0; i--) {
        if (len >= T.knots[i + 1] - 2) {
          inkUpTo(i, true);
          break;
        }
      }
    };

    if (reduce) {
      const settle = () => {
        layout();
        T.L = T.total;
        inkUpTo(sts.length - 1, false);
        draw();
      };
      settle();
      window.addEventListener("resize", settle);
      return () => window.removeEventListener("resize", settle);
    }

    let raf = 0;
    const frame = () => {
      raf = 0;
      if (!T.ready) layout();
      const wr = wrap.getBoundingClientRect();
      T.tL = lengthForY(window.innerHeight * (small() ? 0.64 : 0.6) - wr.top);
      T.L += (T.tL - T.L) * 0.16;
      if (Math.abs(T.tL - T.L) < 0.4) T.L = T.tL;
      draw();
      if (T.L !== T.tL || Math.abs(T.tilt) > 0.05) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        T.ready = false;
        kick();
      }, 120);
    };
    const onVisibility = () => {
      if (!document.hidden) kick();
    };
    // Web fonts change line heights, and with them where each stamp sits
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      T.ready = false;
      kick();
    });
    // The site layout scrolls inside <main>, so catch scroll from any element (capture phase)
    document.addEventListener("scroll", kick, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    kick();
    return () => {
      alive = false;
      document.removeEventListener("scroll", kick, { capture: true });
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimeout(resizeTimer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Copy changes with the language, which moves the stamps: measure the trail again
  useEffect(() => {
    window.dispatchEvent(new Event("resize"));
  }, [isZh]);

  return (
    <div className={s.stepsWrap} ref={wrapRef}>
      <svg className={s.trail} aria-hidden="true">
        <defs>
          <mask id="ppg-trail-mask" maskUnits="userSpaceOnUse" x="-50" y="-50" width="2000" height="3000">
            <path data-trail-mask fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
          </mask>
        </defs>
        <path data-trail-pencil fill="none" stroke="#3A3532" strokeOpacity=".12" strokeWidth="1.2" strokeDasharray="3 6" />
        <path data-trail-ink fill="none" stroke="#3A3532" strokeOpacity=".5" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0.1 10" mask="url(#ppg-trail-mask)" />
      </svg>
      <svg data-inkpad className={s.inkpad} viewBox="0 0 120 54" aria-hidden="true">
        <ellipse cx="60" cy="50" rx="56" ry="4" fill="rgba(58,53,50,.08)" />
        <rect x="4" y="8" width="112" height="40" rx="11" fill="#FFFDF9" stroke="#3A3532" strokeWidth="2.2" />
        <rect x="13" y="14" width="94" height="22" rx="7" fill="#F2836B" opacity=".9" />
        <path d="M22 20h34M22 26h50" stroke="#FFFDF9" strokeWidth="1.5" strokeLinecap="round" opacity=".55" />
      </svg>
      <span data-endmark data-nostamp className={s.endmark} aria-hidden="true">
        {isZh ? "读者出发" : "Readers set off"}
      </span>
      <div data-presser className={s.presser} aria-hidden="true">
        <svg data-pbody className={s.pbody} viewBox="0 0 48 66">
          <ellipse cx="24" cy="63" rx="15" ry="3" fill="rgba(58,53,50,.2)" />
          <HandStamp faceFill={INKS[0]} faceRef={pfaceRef} />
        </svg>
      </div>
      <ol className={s.steps}>
        {STEPS.map((step, i) => (
          <li key={step.title[1]} data-step className={s.step} style={{ "--c": INKS[i] } as CSSProperties}>
            <div data-st className={s.st}>
              <span className={s.no}>{i + 1}</span>
              <svg viewBox="0 0 112 112" aria-hidden="true" style={{ color: INKS[i] }}>
                <g filter={INK_FINE} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                  {step.art}
                </g>
              </svg>
            </div>
            <div className={s.stepTxt}>
              <h3>{step.title[L]}</h3>
              <p>{step.body[L]}</p>
              {step.extra?.(isZh)}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
