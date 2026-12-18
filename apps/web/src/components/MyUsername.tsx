"use client";

import React, { useCallback, useEffect, useState } from "react";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";
import { Check, Copy, Loader2, Pencil, RotateCw, X } from "lucide-react";

/** 36px icon button; tap-area stretches its touch target to 44px */
const ICON_BUTTON =
  "tap-area w-9 h-9 rounded-card flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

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
        <div className="mt-1.5 flex items-center gap-1 text-sm text-ink-muted">
          <span>{isZh ? "用户名没加载出来。" : "Couldn't load your username."}</span>
          <button
            type="button"
            onClick={() => load()}
            className="tap-area inline-flex items-center gap-1 h-9 px-2 rounded-card font-semibold text-mint-deep hover:bg-butter/25 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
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
        <span className="h-4 w-28 rounded bg-ink/10 animate-pulse motion-reduce:animate-none" />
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
        <span className="font-round font-semibold text-ink-muted">@</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={21}
          autoFocus
          aria-label={isZh ? "新用户名" : "New username"}
          aria-invalid={!valid}
          // 16px on phones so iOS Safari does not zoom into the field
          className="j-field min-h-0 h-10 w-44 rounded-card px-3 font-round font-semibold text-base sm:text-sm"
        />
        <button
          type="submit"
          disabled={!valid || saving}
          aria-label={isZh ? "保存用户名" : "Save username"}
          className={cn(ICON_BUTTON, "border-[1.5px] border-ink bg-paper text-mint-deep hover:bg-butter/25 disabled:opacity-50 disabled:cursor-not-allowed")}
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label={isZh ? "取消" : "Cancel"}
          className={cn(ICON_BUTTON, "text-ink-muted hover:text-ink hover:bg-butter/25")}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    );
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
      {/* Something to copy and send on, so it is written like a code */}
      <span className="font-round font-semibold text-base text-ink" translate="no">@{username}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={isZh ? "复制用户名" : "Copy username"}
        className={cn(ICON_BUTTON, copied ? "text-mint-deep" : "text-ink-muted hover:text-ink hover:bg-butter/25")}
      >
        {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setDraft(username);
          setEditing(true);
        }}
        aria-label={isZh ? "修改用户名" : "Edit username"}
        className={cn(ICON_BUTTON, "text-ink-muted hover:text-ink hover:bg-butter/25")}
      >
        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <span className="basis-full text-xs text-ink-muted">
        {isZh
          ? "把用户名发给创作者，对方可以直接授权路线给你，不用发码。"
          : "Send this to a creator and they can grant you a route directly, no code needed."}
      </span>
    </div>
  );
}
