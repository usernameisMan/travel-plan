"use client";

import React, { useCallback, useEffect, useState } from "react";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { toast } from "@/components/ui/toaster";
import { Check, Copy, Loader2, Pencil, RotateCw, X } from "lucide-react";

const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;
// Quiet retries before showing the failure, so a cold server start does not hide the row
const RETRY_DELAYS_MS = [800, 2000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The signed-in user's username, which creators type in to grant them access. Buttons keep 44px touch targets via tap-area. */
export function MyUsername({ isZh }: { isZh: boolean }) {
  const [username, setUsername] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const hasToken = useAuthStore((state) => Boolean(state.token));

  const load = useCallback(async (isCancelled: () => boolean = () => false) => {
    setLoadFailed(false);
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await http.get<{ data: { username: string } }>("/api/me/account");
        if (!isCancelled()) setUsername(res.data.username);
        return;
      } catch (err) {
        // A 401 means the session is over; http already handles that, retrying will not help
        const retryable = !(err instanceof HttpError && err.status === 401);
        if (!retryable || attempt >= RETRY_DELAYS_MS.length) {
          console.warn("Could not load username:", err);
          if (!isCancelled()) setLoadFailed(true);
          return;
        }
        await wait(RETRY_DELAYS_MS[attempt]);
        if (isCancelled()) return;
      }
    }
  }, []);

  // Wait for TokenGuard to put the token in the store instead of firing a request that must fail
  useEffect(() => {
    if (!hasToken || username) return;
    let cancelled = false;
    load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [hasToken, username, load]);

  if (!username) {
    if (loadFailed) {
      return (
        <div className="mt-1.5 flex items-center gap-1 text-sm text-gray-500">
          <span>{isZh ? "用户名没加载出来。" : "Couldn't load your username."}</span>
          <button
            type="button"
            onClick={() => load()}
            className="tap-area inline-flex items-center gap-1 h-9 px-2 rounded-lg font-medium text-brand-700 hover:bg-brand-50"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            {isZh ? "重试" : "Retry"}
          </button>
        </div>
      );
    }
    // Hold the row's height so the header does not jump when the name arrives
    return (
      <div role="status" aria-label={isZh ? "正在加载用户名" : "Loading username"} className="mt-1.5 h-9 flex items-center">
        <span className="h-4 w-28 rounded bg-gray-100 animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  const trimmed = draft.trim().replace(/^@/, "");
  const valid = USERNAME_PATTERN.test(trimmed);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || saving) return;
    if (trimmed === username) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const res = await http.put<{ data: { username: string } }>("/api/me/account", { username: trimmed });
      setUsername(res.data.username);
      setEditing(false);
      toast.success(isZh ? "用户名已保存" : "Username saved");
    } catch (err) {
      const message = err instanceof HttpError && typeof err.body?.message === "string" ? err.body.message : null;
      toast.error(message || (isZh ? "保存失败，请重试" : "Could not save, please try again"));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(username);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(isZh ? "复制失败" : "Copy failed");
    }
  };

  if (editing) {
    return (
      <form onSubmit={save} className="mt-1.5 flex items-center gap-2">
        <span className="text-sm text-gray-500">@</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={21}
          autoFocus
          aria-label={isZh ? "新用户名" : "New username"}
          aria-invalid={!valid}
          className="h-9 w-40 rounded-lg bg-white border border-gray-300 px-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-400"
        />
        <button
          type="submit"
          disabled={!valid || saving}
          aria-label={isZh ? "保存用户名" : "Save username"}
          className="tap-area w-9 h-9 rounded-lg flex items-center justify-center bg-brand-600 text-white disabled:opacity-40"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label={isZh ? "取消" : "Cancel"}
          className="tap-area w-9 h-9 rounded-lg flex items-center justify-center text-gray-500 hover:bg-gray-100"
        >
          <X className="w-4 h-4" />
        </button>
      </form>
    );
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-gray-700">
      <span className="font-semibold">@{username}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={isZh ? "复制用户名" : "Copy username"}
        className="tap-area w-9 h-9 rounded-lg flex items-center justify-center text-gray-500 hover:text-brand-700 hover:bg-brand-50"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setDraft(username);
          setEditing(true);
        }}
        aria-label={isZh ? "修改用户名" : "Edit username"}
        className="tap-area w-9 h-9 rounded-lg flex items-center justify-center text-gray-500 hover:text-brand-700 hover:bg-brand-50"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <span className="basis-full text-xs text-gray-500">
        {isZh
          ? "把用户名发给创作者，对方可以直接授权路线给你，不用发码。"
          : "Send this to a creator and they can grant you a route directly, no code needed."}
      </span>
    </div>
  );
}
