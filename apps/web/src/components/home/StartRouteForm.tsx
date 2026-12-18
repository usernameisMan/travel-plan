"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { INK_FINE } from "./InkDefs";
import s from "./home.module.css";

export interface ExampleChip {
  label: string;
  prompt: string;
}

interface StartRouteFormProps {
  id: string;
  isZh: boolean;
  signedOut: boolean;
  /** Opens the editor with the prompt (signing in first when needed) */
  onStart: (prompt: string) => void;
  chips?: ExampleChip[];
  /** Lines under the field */
  footer: ReactNode;
}

// Long enough for the 「收到」 stamp to land before the page starts to leave
const LEAVE_DELAY_MS = 420;

/**
 * The one primary action of the page: a line about the trip, then 开始做路线. An empty submit
 * nudges the field and says what to write; a real one presses a 「收到」 stamp and opens the editor.
 */
export function StartRouteForm({ id, isZh, signedOut, onStart, chips, footer }: StartRouteFormProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stampKey, setStampKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const msgId = `${id}-msg`;

  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  // Coming back to the page (browser Back) restores the button
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const prompt = value.trim();
    if (!prompt) {
      setError(true);
      // Replay the nudge on every empty try, not only the first
      const field = fieldRef.current;
      if (field) {
        field.classList.remove(s.fieldErr);
        void field.getBoundingClientRect();
        field.classList.add(s.fieldErr);
      }
      inputRef.current?.focus();
      return;
    }
    setError(false);
    setBusy(true);
    setStampKey((n) => n + 1);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => onStart(prompt), reduce ? 0 : LEAVE_DELAY_MS);
  };

  let message = "";
  if (error) {
    message = isZh
      ? chips
        ? "先写一句想去哪儿，比如「成都 3 日美食」，或点下面的示例。"
        : "先写一句想去哪儿，比如「成都 3 日美食」。"
      : chips
        ? "Write one line first, like “3 food days in Chengdu”, or tap an example below."
        : "Write one line first, like “3 food days in Chengdu”.";
  } else if (busy) {
    message = signedOut
      ? isZh
        ? "收到！先登录，回来就接着做这条路线。"
        : "Got it! Sign in first and you will pick up right here."
      : isZh
        ? `收到「${value.trim()}」，正在打开地图，把地点标上去、排好每天怎么走…`
        : `Got “${value.trim()}”. Opening the map to pin the places and order each day…`;
  }

  return (
    <form className={s.entry} onSubmit={submit} noValidate>
      <label className={s.entryLabel} htmlFor={id}>
        {isZh ? "今天想去哪儿？写一句就行" : "Where to? One line is enough"}
      </label>
      <div className={s.row}>
        <div ref={fieldRef} className={cn(s.field, error && s.fieldErr)}>
          <input
            ref={inputRef}
            id={id}
            type="text"
            autoComplete="off"
            enterKeyHint="go"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (e.target.value.trim()) setError(false);
            }}
            placeholder={isZh ? "比如：成都 3 日美食" : "e.g. 3 food days in Chengdu"}
            aria-describedby={msgId}
            aria-invalid={error || undefined}
          />
        </div>
        <button className={s.go} type="submit" disabled={busy}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="7" y="13" width="10" height="5" rx="1.5" />
            <path d="M9.5 13v-2.5h5V13M12 10.5V7.5" />
            <circle cx="12" cy="5.5" r="2" />
            <path d="M5 21h14" />
          </svg>
          <span>{busy ? (isZh ? "正在打开…" : "Opening…") : isZh ? "开始做路线" : "Start a route"}</span>
        </button>
        {stampKey > 0 && (
          <svg key={stampKey} className={cn(s.got, s.gotOn)} viewBox="0 0 80 80" aria-hidden="true">
            <g filter={INK_FINE} fill="none" stroke="currentColor">
              <circle cx="40" cy="40" r="35" strokeWidth="3.5" />
              <circle cx="40" cy="40" r="29" strokeWidth="1.2" />
              <text x="40" y={isZh ? 38 : 37} textAnchor="middle" className={isZh ? s.svgDisplay : s.svgRound} fontSize={isZh ? 17 : 13} fill="currentColor" stroke="none">
                {isZh ? "收到" : "GOT IT"}
              </text>
              <text x="40" y="55" textAnchor="middle" className={s.svgRound} fontSize="9" letterSpacing="1" fill="currentColor" stroke="none">
                PLANPINGO
              </text>
            </g>
          </svg>
        )}
      </div>
      <p className={cn(s.msg, busy && !error && s.ok)} id={msgId} aria-live="polite">
        {message}
      </p>
      {chips && (
        <div className={s.chips} role="group" aria-label={isZh ? "试试这些" : "Try one of these"}>
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className={s.chip}
              onClick={() => {
                setValue(chip.prompt);
                setError(false);
                inputRef.current?.focus();
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}
      <p className={s.smalls}>{footer}</p>
    </form>
  );
}
