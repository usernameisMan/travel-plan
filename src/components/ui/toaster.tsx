"use client";

import React from "react";
import { create } from "zustand";
import { usePathname } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Playing its exit; removed from the list once that is over */
  leaving?: boolean;
}

/** Matches .animate-toast-out in globals.css */
const EXIT_MS = 150;

interface ToastState {
  toasts: ToastItem[];
  addToast: (item: Omit<ToastItem, "id">, duration?: number) => string;
  removeToast: (id: string) => void;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  addToast: (item, duration = 3500) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...item, id }] }));
    if (duration > 0) {
      setTimeout(() => get().removeToast(id), duration);
    }
    return id;
  },
  // Fade it out first, then take it away, so the stack below closes up after it has gone
  removeToast: (id) => {
    const target = get().toasts.find((t) => t.id === id);
    if (!target || target.leaving) return;
    set((state) => ({ toasts: state.toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)) }));
    setTimeout(() => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })), EXIT_MS);
  },
}));

export const toast = {
  success: (message: string, opts?: { actionLabel?: string; onAction?: () => void; duration?: number }) =>
    useToastStore.getState().addToast({ type: "success", message, actionLabel: opts?.actionLabel, onAction: opts?.onAction }, opts?.duration),
  error: (message: string, opts?: { duration?: number }) =>
    useToastStore.getState().addToast({ type: "error", message }, opts?.duration ?? 4500),
  info: (message: string, opts?: { actionLabel?: string; onAction?: () => void; duration?: number }) =>
    useToastStore.getState().addToast({ type: "info", message, actionLabel: opts?.actionLabel, onAction: opts?.onAction }, opts?.duration),
};

export const Toaster: React.FC = () => {
  const { toasts, removeToast } = useToastStore();
  const { language } = useLanguageStore();
  // The phone editor stacks a slim nav and a map toolbar at the top: drop toasts below both so they never cover search
  const inEditor = usePathname()?.startsWith("/createTravelPlan") ?? false;

  return (
    <div
      // Always in the page: screen readers only announce changes inside a live region they already know
      role="status"
      aria-live="polite"
      className={cn(
        "fixed right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none",
        inEditor ? "top-[7.5rem] md:top-20" : "top-20"
      )}>
      {toasts.map((item) => {
        const styles =
          item.type === "success"
            ? "bg-white/95 border-emerald-200 text-gray-800"
            : item.type === "error"
            ? "bg-white/95 border-red-200 text-gray-800"
            : "bg-white/95 border-brand-200 text-gray-800";

        const Icon =
          item.type === "success"
            ? CheckCircle2
            : item.type === "error"
            ? AlertCircle
            : Info;

        const iconColor =
          item.type === "success"
            ? "text-emerald-500"
            : item.type === "error"
            ? "text-red-500"
            : "text-brand-500";

        return (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : undefined}
            className={cn(
              "flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border backdrop-blur-md",
              item.leaving
                ? "pointer-events-none animate-toast-out"
                : "pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-200 ease-out-expo",
              styles
            )}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            <p className="text-sm font-medium flex-1 leading-snug">{item.message}</p>
            {item.actionLabel && item.onAction && (
              <button
                onClick={() => {
                  item.onAction?.();
                  removeToast(item.id);
                }}
                className="text-xs font-semibold text-brand-600 hover:text-brand-800 px-2 py-1 rounded-md hover:bg-brand-50 transition shrink-0"
              >
                {item.actionLabel}
              </button>
            )}
            <button
              onClick={() => removeToast(item.id)}
              className="tap-area text-gray-500 hover:text-gray-700 p-0.5 rounded transition shrink-0"
              aria-label={language === "zh" ? "关闭提示" : "Close notification"}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
