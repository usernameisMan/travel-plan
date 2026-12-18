"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

/** Two lines on phones with a toggle when there is more; the full text on larger screens. */
export function ClampedText({ text, className }: { text: string; className?: string }) {
  const { language } = useLanguageStore();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    setExpanded(false);
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // Once expanded nothing is cut off, so keep the last answer
      if (el.dataset.expanded !== "true") setOverflows(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  return (
    <div>
      <p ref={ref} data-expanded={expanded} className={cn(className, !expanded && "max-md:line-clamp-2")}>
        {text}
      </p>
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="tap-area md:hidden text-xs font-semibold text-mint-deep underline-offset-2 hover:underline"
        >
          {expanded
            ? language === "zh"
              ? "收起"
              : "Less"
            : language === "zh"
            ? "展开全文"
            : "More"}
        </button>
      )}
    </div>
  );
}
