"use client";

import React, { useEffect, useState } from "react";
import { http, HttpError } from "@/lib/http";
import { toast } from "@/components/ui/toaster";
import { Check, Copy, Loader2, Pencil, X } from "lucide-react";

const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;

/** The signed-in user's username, which creators type in to grant them access. Styled for a dark header. */
export function MyUsername({ isZh }: { isZh: boolean }) {
  const [username, setUsername] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    http
      .get<{ data: { username: string } }>("/api/me/account")
      .then((res) => setUsername(res.data.username))
      .catch((err) => console.warn("Could not load username:", err));
  }, []);

  if (!username) return null;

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
      <form onSubmit={save} className="mt-1.5 flex items-center gap-1.5">
        <span className="text-sm text-gray-300">@</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={21}
          autoFocus
          aria-label={isZh ? "新用户名" : "New username"}
          aria-invalid={!valid}
          className="h-8 w-40 rounded-lg bg-white/10 border border-white/20 px-2 text-sm text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-400"
        />
        <button
          type="submit"
          disabled={!valid || saving}
          aria-label={isZh ? "保存用户名" : "Save username"}
          className="w-8 h-8 rounded-lg flex items-center justify-center bg-brand-600 disabled:opacity-40"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label={isZh ? "取消" : "Cancel"}
          className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </form>
    );
  }

  return (
    <div className="mt-1.5 flex items-center gap-1 text-sm text-gray-200">
      <span title={isZh ? "创作者可以用这个用户名直接授权给你" : "Creators can grant you access with this username"}>
        @{username}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={isZh ? "复制用户名" : "Copy username"}
        className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10"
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
        className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
