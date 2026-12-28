"use client";

import React, { useState } from "react";
import { Smartphone } from "lucide-react";
import { JournalButton, Paper } from "@/components/journal";
import type { MyAccount } from "@/components/MyUsername";
import { toast } from "@/components/ui/toaster";
import { http, HttpError } from "@/lib/http";

// Same limits as the backend's lib/passwords.ts
const MIN_LENGTH = 8;
const MAX_LENGTH = 72;

/**
 * Opening this account in the WeChat mini program: a password for the username, and the WeChat users
 * bound to the account. Hidden while the backend does not say how the account is signed in to.
 */
export function MiniProgramLogin({
  account,
  isZh,
  onSaved,
}: {
  account: MyAccount | null;
  isZh: boolean;
  onSaved: (account: MyAccount) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"password" | "unbind" | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (!account?.signIns) return null;
  const hasPhone = account.signIns.includes("phone");
  const hasPassword = account.signIns.includes("password");
  const hasWechat = account.signIns.includes("wechat_mp");

  const failed = (err: unknown) =>
    err instanceof HttpError && err.body?.code === "WEBSITE_ONLY"
      ? isZh ? "请重新登录网站后再设置。" : "Sign in to the website again first."
      : isZh ? "没有保存成功，请稍后重试。" : "Could not save. Try again later.";

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < MIN_LENGTH) {
      setError(isZh ? `密码至少 ${MIN_LENGTH} 个字符。` : `Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    setBusy("password");
    setError("");
    try {
      const res = await http.put<{ data: MyAccount }>("/api/me/password", { password });
      onSaved({ ...account, ...res.data });
      setPassword("");
      setEditing(false);
      toast.success(isZh ? "小程序登录密码已保存" : "Mini program password saved");
    } catch (err) {
      setError(failed(err));
    } finally {
      setBusy(null);
    }
  };

  const unbind = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy("unbind");
    try {
      const res = await http.delete<{ data: MyAccount }>("/api/me/wechat");
      onSaved({ ...account, ...res.data });
      toast.success(isZh ? "已解除微信绑定" : "WeChat disconnected");
    } catch (err) {
      toast.error(failed(err));
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  };

  return (
    <Paper id="mini-program" className="shadow-card scroll-mt-24 p-5 sm:p-7 space-y-4">
      <h2 className="font-display text-xl text-ink flex items-center gap-2">
        <Smartphone className="w-5 h-5 text-mint-deep" aria-hidden="true" />
        {isZh ? "在微信小程序里用这个账号" : "Use this account in the WeChat mini program"}
      </h2>
      <p className="text-sm text-ink-soft leading-relaxed">
        {isZh
          ? `在小程序的「我的路线」点「登录」，${hasPhone ? "用注册的手机号，或" : ""}用用户名和密码登录。登录后微信会绑定这个账号，路线、收藏和已解锁的攻略两边同步。`
          : `In the mini program, open 我的路线 and tap 登录, then sign in with ${hasPhone ? "your phone number, or with " : ""}your username and password. Your WeChat is then connected to this account, and routes, favorites and unlocked routes stay in sync.`}
      </p>

      <div className="space-y-2">
        <p className="text-sm text-ink">
          {isZh ? "用户名" : "Username"}{" "}
          <span className="font-round font-semibold" translate="no">{account.username}</span>
          <span className="text-ink-muted">
            {" · "}
            {hasPassword ? (isZh ? "已设置密码" : "password set") : isZh ? "还没有设置密码" : "no password yet"}
          </span>
        </p>
        {editing ? (
          <form onSubmit={savePassword} className="space-y-2" noValidate>
            <label htmlFor="mini-password" className="block text-sm font-semibold text-ink">
              {isZh ? `新密码（${MIN_LENGTH}–${MAX_LENGTH} 个字符）` : `New password (${MIN_LENGTH}–${MAX_LENGTH} characters)`}
            </label>
            {/* Lets password managers save the pair */}
            <input type="text" name="username" autoComplete="username" value={account.username} readOnly hidden />
            <input
              id="mini-password"
              type="password"
              autoComplete="new-password"
              value={password}
              maxLength={MAX_LENGTH}
              autoFocus
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "mini-password-error" : undefined}
              className="j-field max-w-sm text-base"
            />
            {error && (
              <p id="mini-password-error" role="alert" className="text-sm text-peach-deep">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <JournalButton type="submit" variant="primary" loading={busy === "password"}>
                {isZh ? "保存密码" : "Save password"}
              </JournalButton>
              <JournalButton
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setPassword("");
                  setError("");
                }}
              >
                {isZh ? "取消" : "Cancel"}
              </JournalButton>
            </div>
          </form>
        ) : (
          <JournalButton variant="paper" onClick={() => setEditing(true)} className="px-4 text-sm">
            {hasPassword ? (isZh ? "换一个密码" : "Change password") : isZh ? "设置小程序登录密码" : "Set a mini program password"}
          </JournalButton>
        )}
      </div>

      {hasWechat && (
        <div className="space-y-2 pt-4 border-t-[1.5px] border-dashed border-ink/15">
          <p className="text-sm text-ink">
            {isZh ? "已绑定微信。换了微信，或不是你本人绑定的，可以在这里解除。" : "WeChat is connected. Disconnect it if you changed WeChat accounts or did not connect it yourself."}
          </p>
          {confirming && (
            <p role="status" className="text-sm text-ink-soft">
              {isZh ? "解除后数据都留在这个账号，小程序需要重新登录才能看到。" : "Your data stays in this account. The mini program has to sign in again to see it."}
            </p>
          )}
          <JournalButton variant="danger" loading={busy === "unbind"} onClick={unbind} className="px-4 text-sm">
            {confirming ? (isZh ? "确认解除" : "Yes, disconnect") : isZh ? "解除微信绑定" : "Disconnect WeChat"}
          </JournalButton>
        </div>
      )}
    </Paper>
  );
}
