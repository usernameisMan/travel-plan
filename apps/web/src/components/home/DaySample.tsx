"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getPlaceType } from "@/lib/placeTypes";
import { cn } from "@/lib/utils";
import { ARC_TOP, INK } from "./InkDefs";
import s from "./home.module.css";

interface SampleStop {
  /** Stored place type key, so the dot and the type name match the editor */
  type: string;
  name: [string, string];
  tip: [string, string];
  /** Rows of the note that opens on hover, focus or tap */
  rows: Array<[[string, string], [string, string]]>;
  ink: string;
  /** The tag opens below the stamp for stops near the top edge */
  below: boolean;
  art: (name: string, isZh: boolean) => ReactNode;
}

// One sample day; the whole block is labelled 示意 (sample) on the page
const STOPS: SampleStop[] = [
  {
    type: "studio",
    name: ["大熊猫基地", "Panda Base"],
    tip: ["07:30 开园，早去人少", "Opens 07:30, go early"],
    rows: [
      [["时间", "Time"], ["07:30 开园", "Opens 07:30"]],
      [["提示", "Tip"], ["早去人少", "Fewer people early"]],
      [["导航", "Go"], ["地铁 3 号线 · 熊猫大道站 A 口出", "Metro Line 3 · Panda Ave, Exit A"]],
    ],
    ink: "#3FAF8F",
    below: true,
    art: (name, isZh) => (
      <>
        <circle cx="80" cy="80" r="72" strokeWidth="5" />
        <circle cx="80" cy="80" r="62" strokeWidth="1.6" fill="currentColor" fillOpacity=".07" />
        <ArcName name={name} isZh={isZh} />
        <circle cx="60" cy="76" r="8" fill="currentColor" stroke="none" />
        <circle cx="100" cy="76" r="8" fill="currentColor" stroke="none" />
        <ellipse cx="80" cy="96" rx="26" ry="22" strokeWidth="3.6" fill="#FFFDF9" />
        <ellipse cx="70" cy="94" rx="6" ry="8.5" transform="rotate(-28 70 94)" fill="currentColor" stroke="none" />
        <ellipse cx="90" cy="94" rx="6" ry="8.5" transform="rotate(28 90 94)" fill="currentColor" stroke="none" />
        <circle cx="71" cy="93" r="2" fill="#FFFDF9" stroke="none" />
        <circle cx="89" cy="93" r="2" fill="#FFFDF9" stroke="none" />
        <ellipse cx="80" cy="103" rx="3.6" ry="2.6" fill="currentColor" stroke="none" />
        <path d="M75 108 q5 4 10 0" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M112 116 q10 -10 8 -24 M114 104 q7 2 12 -2 M112 112 q-6 -4 -12 -2" strokeWidth="2.4" strokeLinecap="round" />
        <StampNo n={1} y={134} size={11} />
      </>
    ),
  },
  {
    type: "restaurant",
    name: ["宽窄巷子", "Kuanzhai Alley"],
    tip: ["午餐就吃巷子小吃", "Street food for lunch"],
    rows: [
      [["安排", "Plan"], ["午餐小吃", "Street-food lunch"]],
      [["交通", "Get there"], ["地铁 + 步行", "Metro + walk"]],
      [["下一站", "Next"], ["人民公园", "People's Park"]],
    ],
    ink: "#F2836B",
    below: false,
    art: (name, isZh) => (
      <>
        <rect x="8" y="8" width="144" height="144" rx="24" strokeWidth="5" />
        <rect x="18" y="18" width="124" height="124" rx="16" strokeWidth="1.6" fill="currentColor" fillOpacity=".07" />
        <text
          x="80"
          y="46"
          textAnchor="middle"
          className={isZh ? s.svgDisplay : s.svgRound}
          fontSize={isZh ? 17 : 12}
          letterSpacing={isZh ? 4 : 1.5}
          fill="currentColor"
          stroke="none"
        >
          {isZh ? name : name.toUpperCase()}
        </text>
        <path d="M36 80 Q58 72 80 63 Q102 72 124 80 L118 85 L42 85 Z" fill="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M36 80 q-3 -5 -6 -6 M124 80 q3 -5 6 -6" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="46" y="89" width="68" height="7" rx="2" fill="currentColor" stroke="none" />
        <path d="M54 96 V124 M106 96 V124" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M68 124 V110 a12 12 0 0 1 24 0 V124" strokeWidth="3" />
        <circle cx="60" cy="100" r="3.2" fill="currentColor" stroke="none" />
        <circle cx="100" cy="100" r="3.2" fill="currentColor" stroke="none" />
        <path d="M38 125 H122" strokeWidth="3" strokeLinecap="round" />
        <StampNo n={2} y={139} size={9} />
      </>
    ),
  },
  {
    type: "forest",
    name: ["人民公园", "People's Park"],
    tip: ["鹤鸣茶社喝盖碗茶", "Tea at Heming teahouse"],
    rows: [
      [["安排", "Plan"], ["鹤鸣茶社盖碗茶", "Lidded-bowl tea at Heming"]],
      [["交通", "Get there"], ["地铁 + 步行", "Metro + walk"]],
      [["下一站", "Next"], ["锦里", "Jinli"]],
    ],
    ink: "#5B9BD5",
    below: true,
    art: (name, isZh) => (
      <>
        <circle cx="80" cy="80" r="72" strokeWidth="5" />
        <circle cx="80" cy="80" r="63" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
        <circle cx="80" cy="80" r="58" strokeWidth="0" fill="currentColor" fillOpacity=".07" />
        <ArcName name={name} isZh={isZh} />
        <path d="M96 70 q-5 -5 0 -10 q5 -5 0 -10" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="80" cy="74" r="4.4" fill="currentColor" stroke="none" />
        <path d="M54 92 Q80 70 106 92 Z" strokeWidth="3.4" strokeLinejoin="round" fill="currentColor" fillOpacity=".25" />
        <path d="M50 95 H110 Q106 118 80 120 Q54 118 50 95 Z" strokeWidth="3.4" strokeLinejoin="round" fill="#FFFDF9" />
        <path d="M62 104 q6 4 12 0 q6 -4 12 0 q6 4 12 0" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="80" cy="124" rx="32" ry="5" strokeWidth="3" />
        <StampNo n={3} y={143} size={9} />
      </>
    ),
  },
  {
    type: "shopping",
    name: ["锦里", "Jinli"],
    tip: ["夜景，拍红灯笼", "Night lanterns"],
    rows: [
      [["时间", "Time"], ["天黑后看夜景", "After dark"]],
      [["机位", "Photo"], ["红灯笼", "Red lanterns"]],
      [["交通", "Get there"], ["地铁 + 步行", "Metro + walk"]],
    ],
    ink: "#D99A1E",
    below: false,
    art: (name, isZh) => (
      <>
        <ellipse cx="80" cy="80" rx="74" ry="66" strokeWidth="5" />
        <ellipse cx="80" cy="80" rx="64" ry="56" strokeWidth="1.6" fill="currentColor" fillOpacity=".08" />
        <text
          x="80"
          y="48"
          textAnchor="middle"
          className={isZh ? s.svgDisplay : s.svgRound}
          fontSize={isZh ? 19 : 14}
          letterSpacing={isZh ? 8 : 3}
          fill="currentColor"
          stroke="none"
        >
          {isZh ? name : name.toUpperCase()}
        </text>
        <path d="M24 62 Q80 82 136 62" strokeWidth="2" />
        <path d="M56 70 v8 M104 70 v8" strokeWidth="2" />
        <rect x="49" y="78" width="14" height="4" rx="1.5" fill="currentColor" stroke="none" />
        <rect x="97" y="78" width="14" height="4" rx="1.5" fill="currentColor" stroke="none" />
        <ellipse cx="56" cy="96" rx="15" ry="14" strokeWidth="3.4" fill="currentColor" fillOpacity=".28" />
        <ellipse cx="104" cy="96" rx="15" ry="14" strokeWidth="3.4" fill="currentColor" fillOpacity=".28" />
        <ellipse cx="56" cy="96" rx="6" ry="14" strokeWidth="1.8" />
        <ellipse cx="104" cy="96" rx="6" ry="14" strokeWidth="1.8" />
        <rect x="50" y="109" width="12" height="4" rx="1.5" fill="currentColor" stroke="none" />
        <rect x="98" y="109" width="12" height="4" rx="1.5" fill="currentColor" stroke="none" />
        <path d="M56 113 v9 M53 114 v7 M59 114 v7 M104 113 v9 M101 114 v7 M107 114 v7" strokeWidth="1.6" strokeLinecap="round" />
        <StampNo n={4} y={134} size={9} />
      </>
    ),
  },
];

const STOP_CLASSES = [s.s1, s.s2, s.s3, s.s4];

function ArcName({ name, isZh }: { name: string; isZh: boolean }) {
  return (
    <text
      className={isZh ? s.svgDisplay : s.svgRound}
      fontSize={isZh ? 15 : 11}
      letterSpacing={isZh ? 3 : 1.5}
      fill="currentColor"
      stroke="none"
    >
      <textPath href={ARC_TOP} startOffset="50%" textAnchor="middle">
        {isZh ? name : name.toUpperCase()}
      </textPath>
    </text>
  );
}

function StampNo({ n, y, size }: { n: number; y: number; size: number }) {
  return (
    <text x="80" y={y} textAnchor="middle" className={s.svgRound} fontSize={size} letterSpacing="2" fill="currentColor" stroke="none">
      {`· 0${n} ·`}
    </text>
  );
}

/** Restarts the re-stamp animation on one stop */
function restamp(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove(s.restamp);
  void el.getBoundingClientRect();
  el.classList.add(s.restamp);
}

/**
 * The right half of the first sheet: one sample day of a Chengdu route, each stop a carved stamp
 * on a faint map. Hover or focus opens a stop's note; a click re-stamps it. On touch a tap opens
 * the note instead, and the four stamps re-press one after another on their own.
 */
export function DaySample({ isZh }: { isZh: boolean }) {
  const L = isZh ? 0 : 1;
  const [shown, setShown] = useState<number | null>(null);
  const stopRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const touchRef = useRef(false);

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    touchRef.current = !fine;
    const closeOnOutside = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(`.${s.stop}`)) setShown(null);
    };
    document.addEventListener("click", closeOnOutside);
    let timer: ReturnType<typeof setInterval> | undefined;
    if (!fine && !reduce) {
      let k = 0;
      timer = setInterval(() => {
        if (!document.hidden) restamp(stopRefs.current[k++ % STOPS.length]);
      }, 3600);
    }
    return () => {
      document.removeEventListener("click", closeOnOutside);
      clearInterval(timer);
    };
  }, []);

  const onStop = (i: number, pointerType: string | undefined) => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) restamp(stopRefs.current[i]);
    if (touchRef.current || (pointerType && pointerType !== "mouse")) setShown((cur) => (cur === i ? null : i));
  };

  const metroHint = STOPS[0].rows[2][1][L];

  return (
    <div className={s.daycol}>
      <div className={s.dayhead}>
        <div>
          <h2>
            {isZh ? "成都" : "Chengdu"}
            <span>{isZh ? "第 1 天" : "Day 1"}</span>
          </h2>
          <p className={s.meta}>
            <span>{isZh ? "地铁 + 步行" : "Metro + walk"}</span>
            <i aria-hidden="true" />
            <span className={s.num}>{isZh ? "4 站" : "4 stops"}</span>
            <i aria-hidden="true" />
            <span className={s.num}>18.6 km</span>
            <i aria-hidden="true" />
            <span className={s.num}>{isZh ? "52 分钟" : "52 min"}</span>
          </p>
        </div>
        <span className={s.shiyi} data-nostamp>
          {isZh ? "示意" : "Sample"}
        </span>
      </div>
      <p className={s.mhint}>
        {isZh ? "轻点纸面空白处盖个小章；点一下站点，看时间和导航。" : "Tap blank paper to stamp it; tap a stop for its time and directions."}
      </p>

      <div className={s.route}>
        <svg className={s.path} viewBox="0 0 668 540" preserveAspectRatio="none" aria-hidden="true">
          <g>
            <path d="M70 16 C 300 2, 560 6, 640 28 C 692 56, 694 440, 664 500 C 626 542, 120 544, 28 512 C -22 474, -24 84, -2 48 C 12 26, 40 18, 70 16 Z" fill="none" stroke="#3FAF8F" strokeOpacity=".13" strokeWidth="16" strokeLinejoin="round" />
            <path d="M70 16 C 300 2, 560 6, 640 28 C 692 56, 694 440, 664 500 C 626 542, 120 544, 28 512 C -22 474, -24 84, -2 48 C 12 26, 40 18, 70 16 Z" fill="none" stroke="#FFFDF9" strokeOpacity=".9" strokeWidth="1.6" strokeDasharray="6 8" />
            <path d="M668 150 C 600 170, 560 230, 500 236 S 380 214, 320 262 S 230 400, 150 430 S 40 470, 0 520" fill="none" stroke="#5B9BD5" strokeOpacity=".16" strokeWidth="18" strokeLinecap="round" />
            <path d="M668 150 C 600 170, 560 230, 500 236 S 380 214, 320 262 S 230 400, 150 430 S 40 470, 0 520" fill="none" stroke="#5B9BD5" strokeOpacity=".22" strokeWidth="1.4" strokeDasharray="3 7" />
            <text x="300" y="2" className={s.svgHand} fontSize="13" fill="#2A7D66" fillOpacity=".55" letterSpacing="3">
              {isZh ? "一 环 路" : "1st Ring Rd"}
            </text>
            <text x="584" y="224" className={s.svgHand} fontSize="13" fill="#356FA6" fillOpacity=".6" letterSpacing={isZh ? 3 : 1}>
              {isZh ? "锦 江" : "Jin River"}
            </text>
          </g>
          <path d="M76 105 C 150 130, 160 300, 248 337 S 350 140, 420 127 S 510 320, 592 359" fill="none" stroke="#3A3532" strokeOpacity=".42" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 10" />
        </svg>
        <svg className={cn(s.path, s.pathM)} viewBox="0 0 340 600" preserveAspectRatio="none" aria-hidden="true">
          <g>
            <path d="M40 -6 C 170 -16, 300 -12, 334 30 C 352 150, 352 470, 332 560 C 300 612, 60 614, 8 566 C -14 470, -14 120, -4 34 C 4 6, 20 -4, 40 -6 Z" fill="none" stroke="#3FAF8F" strokeOpacity=".13" strokeWidth="12" strokeLinejoin="round" />
            <path d="M40 -6 C 170 -16, 300 -12, 334 30 C 352 150, 352 470, 332 560 C 300 612, 60 614, 8 566 C -14 470, -14 120, -4 34 C 4 6, 20 -4, 40 -6 Z" fill="none" stroke="#FFFDF9" strokeOpacity=".9" strokeWidth="1.4" strokeDasharray="5 7" />
            <path d="M340 230 C 300 250, 260 260, 220 262 S 140 290, 120 330 S 60 420, 0 450" fill="none" stroke="#5B9BD5" strokeOpacity=".16" strokeWidth="14" strokeLinecap="round" />
            <text x="250" y="290" className={s.svgHand} fontSize="13" fill="#356FA6" fillOpacity=".6" letterSpacing={isZh ? 2 : 1}>
              {isZh ? "锦 江" : "Jin River"}
            </text>
            <text x="134" y="-12" className={s.svgHand} fontSize="12" fill="#2A7D66" fillOpacity=".55" letterSpacing="2">
              {isZh ? "一 环 路" : "1st Ring Rd"}
            </text>
          </g>
          <path d="M85 60 C 170 60, 170 150, 255 150 C 330 150, 300 250, 170 262 S 40 300, 85 360 C 170 370, 170 450, 255 450" fill="none" stroke="#3A3532" strokeOpacity=".42" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 9" />
        </svg>

        {STOPS.map((stop, i) => {
          const type = getPlaceType(stop.type);
          const typeName = isZh ? type.zhName : type.name;
          const name = stop.name[L];
          const label = isZh
            ? `第 ${i + 1} 站 ${name}，${typeName}。${stop.tip[0]}。按 Enter 重新盖章`
            : `Stop ${i + 1}: ${name}, ${typeName}. ${stop.tip[1]}. Press Enter to stamp it again`;
          return (
            <button
              key={stop.type}
              ref={(el) => {
                stopRefs.current[i] = el;
              }}
              type="button"
              className={cn(s.stop, STOP_CLASSES[i], stop.below && s.below, shown === i && s.show)}
              aria-label={label}
              onClick={(e) => onStop(i, (e.nativeEvent as PointerEvent).pointerType)}
            >
              <span className={s.no}>{i + 1}</span>
              <span className={s.face} style={{ color: stop.ink }}>
                <svg viewBox="0 0 160 160" aria-hidden="true">
                  <g filter={INK} fill="none" stroke="currentColor">
                    {stop.art(name, isZh)}
                  </g>
                </svg>
              </span>
              <span className={s.note}>
                <span className={s.nm}>{name}</span>
                <span className={s.ty}>
                  <i style={{ background: type.color }} />
                  {typeName}
                </span>
                <span className={s.tip}>{stop.tip[L]}</span>
              </span>
              <span className={s.tag} aria-hidden="true">
                <b>{name}</b>
                {stop.rows.map(([k, v]) => (
                  <span key={k[1]} style={{ display: "block" }}>
                    <span className={s.k}>{k[L]}</span>
                    {v[L]}
                  </span>
                ))}
                <span className={s.hint}>{isZh ? "点一下或按 Enter，再盖一次" : "Click or press Enter to stamp it again"}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className={s.navhint} data-nostamp>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="3" width="14" height="14" rx="4" />
          <path d="M5 11h14M9 17l-2 4M15 17l2 4" />
          <circle cx="9" cy="14" r=".6" fill="currentColor" />
          <circle cx="15" cy="14" r=".6" fill="currentColor" />
        </svg>
        <span>
          <b>{isZh ? "导航提示" : "Directions"}</b>
          {metroHint}
        </span>
        <span className={s.to}>{isZh ? "去第 1 站" : "To stop 1"}</span>
      </div>
    </div>
  );
}
