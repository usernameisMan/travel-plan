"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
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
      <div className="w-full max-w-sm text-center bg-white rounded-2xl p-8 border border-gray-200">
        <Icon className="w-9 h-9 mx-auto mb-4 text-gray-400" aria-hidden="true" />
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {text && <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">{text}</p>}
        <div className="mt-6 flex flex-col gap-2">
          {kind !== "notFound" && (
            <Button
              onClick={onRetry}
              className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
            >
              <RotateCw className="w-4 h-4 mr-1.5" aria-hidden="true" />
              {isZh ? "重试" : "Try again"}
            </Button>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
