"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { INK } from "./InkDefs";
import s from "./home.module.css";

/** Carved-stamp drawings, one per step, in the same ink as the hero stamps */
const ART: ReactNode[] = [
  // A speech bubble with one typed line
  <g key="say" filter={INK} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <rect x="14" y="20" width="92" height="58" rx="16" strokeWidth="4" fill="currentColor" fillOpacity=".1" />
    <path d="M36 78 L30 98 L54 78" strokeWidth="4" fill="currentColor" fillOpacity=".1" />
    <path d="M30 42 H90 M30 56 H70" strokeWidth="4" />
    <circle cx="86" cy="56" r="3.5" fill="currentColor" stroke="none" />
  </g>,
  // A map scrap with a dotted route and three pins, one being moved
  <g key="map" filter={INK} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 26 L42 16 L76 26 L110 16 V96 L76 106 L42 96 L10 106 Z" strokeWidth="4" fill="currentColor" fillOpacity=".08" />
    <path d="M42 16 V96 M76 26 V106" strokeWidth="2" strokeDasharray="3 6" />
    <path d="M26 82 Q44 50 60 64 T94 40" strokeWidth="3.4" strokeDasharray="0.1 9" />
    <circle cx="26" cy="82" r="7" strokeWidth="3.4" fill="currentColor" fillOpacity=".3" />
    <circle cx="60" cy="64" r="7" strokeWidth="3.4" fill="currentColor" fillOpacity=".3" />
    <path d="M94 26 a11 11 0 0 1 11 11 c0 9 -11 19 -11 19 s-11 -10 -11 -19 a11 11 0 0 1 11 -11 Z" strokeWidth="3.4" fill="currentColor" fillOpacity=".3" />
    <path d="M70 34 q8 -8 16 -4" strokeWidth="3" />
  </g>,
  // A phone showing the route, the next stop ringed
  <g key="go" filter={INK} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <rect x="34" y="8" width="52" height="98" rx="11" strokeWidth="4" fill="currentColor" fillOpacity=".08" />
    <path d="M52 17 H68" strokeWidth="3.4" />
    <path d="M48 88 Q48 64 62 60 T72 30" strokeWidth="3.4" strokeDasharray="0.1 8" />
    <circle cx="48" cy="88" r="5" fill="currentColor" stroke="none" />
    <circle cx="72" cy="32" r="7" strokeWidth="3.4" fill="currentColor" fillOpacity=".3" />
    <circle cx="72" cy="32" r="13" strokeWidth="2" strokeDasharray="3 5" />
    <path d="M14 52 q-6 8 0 16 M100 44 q6 8 0 16" strokeWidth="3" />
  </g>,
];

const INKS = ["#B4452E", "#2A7D66", "#356FA6"];

const STEPS: { title: [string, string]; body: [string, string] }[] = [
  {
    title: ["说一句话", "Say it in one line"],
    body: [
      "写下去哪儿、玩几天，或者贴一张攻略截图。AI 把地点标上地图，按顺路排好每一天。",
      "Type where and for how long, or paste a guide screenshot. AI pins the places and puts each day in order.",
    ],
  },
  {
    title: ["在地图上改", "Fix it on the map"],
    body: [
      "拖一拖就能换天、换顺序，给每一站补上照片和心得。没保存的修改会先留在这台设备上。",
      "Drag stops to another day or into a new order, and add photos and tips to each one. Unsaved edits stay on this device.",
    ],
  },
  {
    title: ["路上跟着走", "Follow it on the road"],
    body: [
      "手机上一站一站跟着导航走，国内用国内地图，海外也能找到。看过的路线没网也能打开。",
      "Follow it stop by stop on your phone, in China or abroad. Routes you have opened still load offline.",
    ],
  },
];

/**
 * How a route gets made: one long strip of paper where three carved stamps, joined by the same
 * dotted trail as the hero day, are pressed in turn as the strip scrolls in. It ends with a link
 * back to the first-screen input, since starting a route is the one thing this page asks of a
 * creator.
 */
export function MakeRouteSteps({ isZh }: { isZh: boolean }) {
  const L = isZh ? 0 : 1;
  return (
    <section className={s.make} aria-labelledby="make-h">
      <div className={s.secHead}>
        <h2 id="make-h">{isZh ? "从一句话，到一张能跟着走的地图" : "From one line to a map you can follow"}</h2>
        <p>{isZh ? "不用从零摆地点：AI 先排好一版，剩下的你来改。" : "No blank page: AI lays out a first draft and you make it yours."}</p>
      </div>
      <div data-paper data-rv className={cn(s.paper, s.makeSheet, s.rv)}>
        <div data-imps className={s.imps} aria-hidden="true" />
        <span className={cn(s.washi, s.stripe, s.w1)} data-par=".05" aria-hidden="true" />
        <span className={cn(s.washi, s.dots, s.w2)} data-par="-.05" aria-hidden="true" />
        <ol className={s.makeSteps}>
          {STEPS.map((step, i) => (
            <li key={step.title[1]} style={{ "--c": INKS[i] } as CSSProperties}>
              <svg className={s.makeArt} viewBox="0 0 120 112" aria-hidden="true">
                {ART[i]}
              </svg>
              <h3>
                <span className={s.makeNo} aria-hidden="true">
                  {i + 1}
                </span>
                {step.title[L]}
              </h3>
              <p>{step.body[L]}</p>
            </li>
          ))}
        </ol>
      </div>
      <a className={s.makeGo} href="#home-prompt">
        {isZh ? "写下第一句，开始做路线" : "Write your first line"}
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 16 V4 M5 9 L10 4 L15 9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </section>
  );
}
