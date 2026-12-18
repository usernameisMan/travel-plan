"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, RotateCw, WifiOff } from "lucide-react";
import { JournalButton, Paper, Washi } from "@/components/journal";
import { ShellStamp } from "@/components/ShellStamp";
import { HttpError, isNetworkError } from "@/lib/http";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

export type LoadErrorKind = "network" | "notFound" | "failed";

export const getLoadErrorKind = (error: unknown): LoadErrorKind => {
  if (isNetworkError(error)) return "network";
  return error instanceof HttpError && [403, 404, 410].includes(error.status) ? "notFound" : "failed";
};

interface Props {
  kind: LoadErrorKind;
  /** What to say when the content is gone; trying again cannot help then */
  notFoundTitle?: string;
  notFoundText?: string;
  onRetry: () => void;
  /** Other ways out, such as a link back to the list */
  children?: React.ReactNode;
  className?: string;
}

/** Tells a connection problem apart from missing content, and retries once the network returns. */
export function LoadError({ kind, notFoundTitle, notFoundText, onRetry, children, className }: Props) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const retryRef = useRef(onRetry);
  retryRef.current = onRetry;

  useEffect(() => {
    if (kind !== "network") return;
    const retry = () => retryRef.current();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [kind]);

  const Icon = kind === "network" ? WifiOff : CircleAlert;
  const title =
    kind === "network"
      ? isZh ? "连不上网络" : "No connection"
      : kind === "notFound"
      ? notFoundTitle || (isZh ? "找不到这个内容" : "Not found")
      : isZh ? "加载失败" : "Could not load";
  const text =
    kind === "network"
      ? isZh ? "内容还在，检查网络后重试。" : "Your content is safe. Check your connection and try again."
      : kind === "notFound"
      ? notFoundText
      : isZh ? "服务器暂时出了问题，请稍后重试。" : "Something went wrong on our side. Please try again.";

  return (
    <div role="alert" className={cn("w-full h-full flex items-center justify-center p-6", className)}>
      <Paper className="w-full max-w-sm text-center px-7 pt-8 pb-7">
        <Washi pattern={kind === "network" ? "dots" : "grid"} className="-top-3 left-1/2 w-24 -translate-x-1/2 -rotate-3" />
        <ShellStamp icon={Icon} tone={kind === "network" ? "sky" : kind === "notFound" ? "butter" : "peach"} className="mx-auto mb-4" />
        <h2 className="font-display font-normal text-2xl tracking-[0.03em] text-ink">{title}</h2>
        {text && <p className="text-sm text-ink-soft mt-2 leading-relaxed">{text}</p>}
        <div className="mt-6 flex flex-col gap-2">
          {kind !== "notFound" && (
            <JournalButton variant="primary" onClick={onRetry}>
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              {isZh ? "重试" : "Try again"}
            </JournalButton>
          )}
          {children}
        </div>
      </Paper>
    </div>
  );
}
