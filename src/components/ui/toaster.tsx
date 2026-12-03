"use client";

import React from "react";
import { create } from "zustand";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastState {
  toasts: ToastItem[];
  addToast: (item: Omit<ToastItem, "id">, duration?: number) => string;
  removeToast: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  addToast: (item, duration = 3500) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...item, id }] }));
    if (duration > 0) {
      setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, duration);
    }
    return id;
  },
  removeToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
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

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-20 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((item) => {
        const styles =
          item.type === "success"
            ? "bg-white/95 border-emerald-200 text-gray-800"
            : item.type === "error"
            ? "bg-white/95 border-red-200 text-gray-800"
            : "bg-white/95 border-purple-200 text-gray-800";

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
            : "text-purple-500";

        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border backdrop-blur-md transition-all animate-in fade-in slide-in-from-top-2 duration-200 ${styles}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            <p className="text-sm font-medium flex-1 leading-snug">{item.message}</p>
            {item.actionLabel && item.onAction && (
              <button
                onClick={() => {
                  item.onAction?.();
                  removeToast(item.id);
                }}
                className="text-xs font-semibold text-purple-600 hover:text-purple-800 px-2 py-1 rounded-md hover:bg-purple-50 transition shrink-0"
              >
                {item.actionLabel}
              </button>
            )}
            <button
              onClick={() => removeToast(item.id)}
              className="text-gray-400 hover:text-gray-600 p-0.5 rounded transition shrink-0"
              aria-label="Close notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
