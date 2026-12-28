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

/** GET /api/me/account. uid and displayName are missing while an older backend is still live. */
export interface MyAccount {
  username: string;
  /** Our own numeric user ID, never changes */
  uid?: number | null;
  /** The editable name; empty when the user never set one */
  displayName?: string;
  /** Name from the sign-in provider, empty when it looked like an email */
  providerName?: string;
  /** The ways this account can be signed in to: auth0, phone, password, wechat_mp */
  signIns?: string[];
}

const MAX_DISPLAY_NAME_LENGTH = 40;

/** Loads the signed-in user's account once a token is there, with quiet retries for a cold server start */
export function useMyAccount() {
  const [account, setAccount] = useState<MyAccount | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const hasToken = useAuthStore((state) => Boolean(state.token));

  const load = useCallback(async (isCancelled: () => boolean = () => false) => {
    setLoadFailed(false);
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await http.get<{ data: MyAccount }>("/api/me/account");
        if (!isCancelled()) setAccount(res.data);
        return;
      } catch (err) {
        // A 401 means the session is over; http already handles that, retrying will not help
        const retryable = !(err instanceof HttpError && err.status === 401);
        if (!retryable || attempt >= RETRY_DELAYS_MS.length) {
          console.warn("Could not load account:", err);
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
    if (!hasToken || account) return;
    let cancelled = false;
    load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [hasToken, account, load]);

  return { account, setAccount, loadFailed, reload: () => load() };
}

const errorMessage = (err: unknown) =>
  err instanceof HttpError && typeof err.body?.message === "string" ? err.body.message : null;

/**
 * The big name on the profile page. It is the same field as the creator nickname; until one is set it
 * shows the sign-in provider's name. Editable only once the backend returns displayName.
 */
export function MyDisplayName({
  account,
  loadFailed,
  fallbackName,
  isZh,
  onSaved,
}: {
  account: MyAccount | null;
  loadFailed: boolean;
  /** Name from the Auth0 session, already stripped when it looked like an email */
  fallbackName: string;
  isZh: boolean;
  onSaved: (account: MyAccount) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const titleClass = "min-w-0 font-display text-2xl sm:text-3xl leading-tight text-ink truncate";
  const defaultName = account?.providerName || fallbackName || (isZh ? "旅行者" : "Traveler");

  if (!account && !loadFailed) {
    // Hold the title's height; showing the provider name first would flash before a custom one
    return (
      <div role="status" aria-label={isZh ? "正在加载名字" : "Loading name"} className="h-8 sm:h-9 flex items-center">
        <span className="h-6 w-40 rounded bg-ink/10 animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  const shown = account?.displayName || defaultName;
  const editable = account !== null && typeof account.displayName === "string";
  const tooLong = Array.from(draft.trim()).length > MAX_DISPLAY_NAME_LENGTH;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || tooLong || saving) return;
    const next = draft.replace(/\s+/g, " ").trim();
    if (next === (account.displayName || "")) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const res = await http.put<{ data: MyAccount }>("/api/me/account", { displayName: next });
      onSaved(res.data);
      setEditing(false);
      toast.success(isZh ? "名字已保存" : "Name saved");
    } catch (err) {
      toast.error(errorMessage(err) || (isZh ? "保存失败，请重试" : "Could not save, please try again"));
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form onSubmit={save} className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={MAX_DISPLAY_NAME_LENGTH + 10}
          placeholder={defaultName}
          autoFocus
          aria-label={isZh ? "你的名字" : "Your name"}
          aria-invalid={tooLong}
          // 16px on phones so iOS Safari does not zoom into the field
          className="j-field min-h-0 h-11 w-56 sm:w-64 rounded-card px-3 font-display text-base sm:text-lg"
        />
        <button
          type="submit"
          disabled={tooLong || saving}
          aria-label={isZh ? "保存名字" : "Save name"}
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
    <div className="flex items-center gap-1 min-w-0">
      <h1 className={titleClass}>{shown}</h1>
      {editable && (
        <button
          type="button"
          onClick={() => {
            setDraft(account?.displayName || "");
            setEditing(true);
          }}
          aria-label={isZh ? "修改名字" : "Edit name"}
          title={isZh ? "名字会显示在你的路线和创作者主页上" : "Shown on your routes and creator page"}
          className={cn(ICON_BUTTON, "flex-shrink-0 text-ink-muted hover:text-ink hover:bg-butter/25")}
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Our own user ID: read-only, copyable. Hidden while an older backend does not return it. */
export function MyUserId({ uid, isZh }: { uid: number | null | undefined; isZh: boolean }) {
  const [copied, setCopied] = useState(false);
  if (typeof uid !== "number") return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(uid));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(isZh ? "复制失败" : "Copy failed");
    }
  };

  return (
    <div className="flex items-center gap-x-2 text-sm text-ink-soft">
      <span className="text-ink-muted">{isZh ? "用户 ID" : "User ID"}</span>
      <span className="font-round font-semibold text-ink" translate="no">
        {uid}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={isZh ? "复制用户 ID" : "Copy user ID"}
        className={cn(ICON_BUTTON, copied ? "text-mint-deep" : "text-ink-muted hover:text-ink hover:bg-butter/25")}
      >
        {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
      </button>
    </div>
  );
}

/** The signed-in user's username, which creators type in to grant them access. Buttons keep 44px touch targets via tap-area. */
export function MyUsername({
  account,
  loadFailed,
  onRetry,
  onSaved,
  isZh,
}: {
  account: MyAccount | null;
  loadFailed: boolean;
  onRetry: () => void;
  onSaved: (account: MyAccount) => void;
  isZh: boolean;
}) {
  const username = account?.username ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!username) {
    if (loadFailed) {
      return (
        <div className="mt-1.5 flex items-center gap-1 text-sm text-ink-muted">
          <span>{isZh ? "用户名没加载出来。" : "Couldn't load your username."}</span>
          <button
            type="button"
            onClick={onRetry}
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
      const res = await http.put<{ data: MyAccount }>("/api/me/account", { username: trimmed });
      // An older backend answers with the username only; keep what we already know
      onSaved({ ...account, ...res.data });
      setEditing(false);
      toast.success(isZh ? "用户名已保存" : "Username saved");
    } catch (err) {
      toast.error(errorMessage(err) || (isZh ? "保存失败，请重试" : "Could not save, please try again"));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(username!);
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
