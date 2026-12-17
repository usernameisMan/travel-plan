"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { http, HttpError } from "@/lib/http";
import { getPassLabel, type PassType } from "@/lib/access";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Loader2, UserCheck, UserPlus, X } from "lucide-react";

export interface GrantRoute {
  id: number;
  name: string;
}

interface Friend {
  username: string;
  displayName: string;
}

interface GrantRecord {
  id: number;
  passType: PassType;
  packetId: number | null;
  routeName: string | null;
  username: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface RemainingCodes {
  subscription: number;
  routes: Record<string, { "1day": number; permanent: number }>;
}

interface Props {
  routes: GrantRoute[];
  isZh: boolean;
  /** Makes sure the auth token is in the store before a request */
  ensureToken: () => Promise<void>;
  /** Opens code generation for a route, or for subscription codes */
  onGenerateCodes: (target: GrantRoute | "subscription") => void;
  /** Called after a grant used up a code, so the page can refresh its own counts */
  onGranted: () => void;
  /** Bumped by the page whenever codes were generated, to reload what is left */
  codesVersion: number;
}

const PASS_TYPES: PassType[] = ["1day", "permanent", "creator_month"];
const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;

const cleanUsername = (raw: string) => raw.trim().replace(/^@/, "");

export default function GrantAccessPanel({ routes, isZh, ensureToken, onGenerateCodes, onGranted, codesVersion }: Props) {
  const [username, setUsername] = useState("");
  const [passType, setPassType] = useState<PassType>("1day");
  const [routeId, setRouteId] = useState<number | null>(routes[0]?.id ?? null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [grants, setGrants] = useState<GrantRecord[]>([]);
  const [remaining, setRemaining] = useState<RemainingCodes | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [granting, setGranting] = useState(false);
  const [addingFriend, setAddingFriend] = useState(false);

  const load = useCallback(async () => {
    try {
      await ensureToken();
      const [grantRes, friendRes] = await Promise.all([
        http.get<{ data: { grants: GrantRecord[]; remaining: RemainingCodes } }>("/api/creator/grants"),
        http.get<{ data: Friend[] }>("/api/friends"),
      ]);
      setGrants(grantRes.data.grants);
      setRemaining(grantRes.data.remaining);
      setFriends(friendRes.data);
      setLoadFailed(false);
    } catch (err) {
      console.error("Failed to load grants:", err);
      setLoadFailed(true);
    }
  }, [ensureToken]);

  useEffect(() => {
    load();
  }, [load, codesVersion]);

  useEffect(() => {
    // Routes can be deleted or arrive after the first render
    if (routeId === null || !routes.some((r) => r.id === routeId)) setRouteId(routes[0]?.id ?? null);
  }, [routes, routeId]);

  const needsRoute = passType !== "creator_month";
  const route = needsRoute ? routes.find((r) => r.id === routeId) ?? null : null;
  const left = useMemo(() => {
    if (!remaining) return null;
    if (passType === "creator_month") return remaining.subscription;
    if (!route) return 0;
    return remaining.routes[String(route.id)]?.[passType === "1day" ? "1day" : "permanent"] ?? 0;
  }, [remaining, passType, route]);

  const target = cleanUsername(username);
  const isUsernameValid = USERNAME_PATTERN.test(target);
  const canGrant = isUsernameValid && (!needsRoute || route !== null) && (left ?? 0) > 0 && !granting;
  const passLabel = getPassLabel(passType, isZh);

  const errorMessage = (err: unknown, fallback: string) =>
    err instanceof HttpError && typeof err.body?.message === "string" ? err.body.message : fallback;

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGrant) return;
    setGranting(true);
    try {
      await ensureToken();
      const res = await http.post<{ data: { grants: GrantRecord[]; remaining: RemainingCodes }; message?: string }>(
        "/api/creator/grants",
        { username: target, passType, packetId: route?.id ?? null }
      );
      setGrants(res.data.grants);
      setRemaining(res.data.remaining);
      toast.success(res.message || (isZh ? `已授权给 ${target}` : `Access granted to ${target}`));
      setUsername("");
      onGranted();
    } catch (err) {
      console.error("Grant failed:", err);
      toast.error(errorMessage(err, isZh ? "授权失败，卡密未消耗" : "Grant failed. No code was used"));
      if (err instanceof HttpError && err.body?.code === "NO_CODES_LEFT") load();
    } finally {
      setGranting(false);
    }
  };

  const handleAddFriend = async () => {
    if (!isUsernameValid) return;
    setAddingFriend(true);
    try {
      await ensureToken();
      const res = await http.post<{ data: Friend[]; message?: string }>("/api/friends", { username: target });
      setFriends(res.data);
      toast.success(res.message || (isZh ? "已添加好友" : "Friend added"));
    } catch (err) {
      console.error("Add friend failed:", err);
      toast.error(errorMessage(err, isZh ? "添加失败，请重试" : "Could not add friend"));
    } finally {
      setAddingFriend(false);
    }
  };

  const handleRemoveFriend = async (friend: Friend) => {
    try {
      await ensureToken();
      const res = await http.delete<{ data: Friend[] }>(`/api/friends/${encodeURIComponent(friend.username)}`);
      setFriends(res.data);
    } catch (err) {
      console.error("Remove friend failed:", err);
      toast.error(isZh ? "删除失败，请重试" : "Could not remove friend");
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(isZh ? "zh-CN" : "en-US", { dateStyle: "short", timeStyle: "short" });

  return (
    <section aria-labelledby="grants-heading" className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6 scroll-mt-20">
      <h2 id="grants-heading" className="text-lg font-bold text-gray-900 flex items-center gap-2">
        <UserCheck className="w-5 h-5 text-brand-600" aria-hidden="true" />
        {isZh ? "授权用户" : "Grant access"}
      </h2>
      <p className="text-sm text-gray-600 mt-1">
        {isZh
          ? "输入对方的用户名直接授权，不需要加好友，也不用发码。每次授权消耗一张同类型的未使用卡密。"
          : "Enter someone's username to give them access directly. No friend request or code needed; each grant uses one unused code of that type."}
      </p>

      {loadFailed && (
        <p className="text-sm text-amber-800 mt-3">
          {isZh ? "授权记录加载失败。" : "Could not load your grants."}{" "}
          <button type="button" onClick={load} className="font-semibold underline">
            {isZh ? "重试" : "Try again"}
          </button>
        </p>
      )}

      <form onSubmit={handleGrant} className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="grant-username">{isZh ? "对方用户名" : "Username"}</Label>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              id="grant-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isZh ? "例如 xiaoming_2026" : "e.g. alex_travels"}
              maxLength={21}
              autoComplete="off"
              className="rounded-xl"
              aria-invalid={Boolean(target) && !isUsernameValid}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!isUsernameValid || addingFriend}
              onClick={handleAddFriend}
              className="rounded-xl flex-shrink-0"
            >
              {addingFriend ? (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              ) : (
                <UserPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
              )}
              {isZh ? "加为好友" : "Add friend"}
            </Button>
          </div>
          {Boolean(target) && !isUsernameValid && (
            <p className="text-xs text-red-600">
              {isZh ? "用户名为 2–20 位字母、数字、下划线或中文" : "2–20 letters, digits, underscores or Chinese characters"}
            </p>
          )}
          {friends.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" aria-label={isZh ? "我的好友" : "Friends"}>
              {friends.map((friend) => (
                <span
                  key={friend.username}
                  className={cn(
                    "inline-flex items-center rounded-full border text-xs",
                    friend.username.toLowerCase() === target.toLowerCase()
                      ? "border-brand-400 bg-brand-50 text-brand-800"
                      : "border-gray-200 text-gray-700"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setUsername(friend.username)}
                    className="pl-3 pr-1.5 py-1 hover:text-brand-700"
                    title={friend.displayName || friend.username}
                  >
                    @{friend.username}
                    {friend.displayName && friend.displayName !== friend.username && (
                      <span className="text-gray-400 ml-1">{friend.displayName}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveFriend(friend)}
                    aria-label={isZh ? `删除好友 ${friend.username}` : `Remove ${friend.username}`}
                    className="pr-2 pl-0.5 py-1 text-gray-400 hover:text-red-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-gray-900 mb-1.5">{isZh ? "授权类型" : "Access type"}</legend>
          <div className="grid grid-cols-3 gap-2">
            {PASS_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={passType === type}
                onClick={() => setPassType(type)}
                className={cn(
                  "rounded-xl border px-2 py-2 text-sm font-semibold transition-colors",
                  passType === type
                    ? "border-brand-500 bg-brand-50 text-brand-800"
                    : "border-gray-200 text-gray-700 hover:border-brand-300"
                )}
              >
                {getPassLabel(type, isZh)}
              </button>
            ))}
          </div>
        </fieldset>

        {needsRoute && (
          <div className="space-y-1.5">
            <Label htmlFor="grant-route">{isZh ? "路线" : "Route"}</Label>
            {routes.length === 0 ? (
              <p className="text-sm text-gray-500">{isZh ? "还没有可以授权的路线。" : "You have no routes to grant yet."}</p>
            ) : (
              <select
                id="grant-route"
                value={routeId ?? ""}
                onChange={(e) => setRouteId(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <div
          className={cn(
            "rounded-xl px-3 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2",
            left === 0 ? "bg-amber-50 text-amber-900" : "bg-brand-50 text-brand-900"
          )}
          aria-live="polite"
        >
          <span>
            {left === null
              ? isZh
                ? "正在查询余卡…"
                : "Checking codes left…"
              : isZh
              ? `余卡：${needsRoute && route ? `「${route.name}」的` : ""}${passLabel}还剩 ${left} 张`
              : `${left} unused ${passLabel} code${left === 1 ? "" : "s"} left${needsRoute && route ? ` for "${route.name}"` : ""}`}
          </span>
          {left === 0 && (needsRoute ? route : true) && (
            <button
              type="button"
              onClick={() => onGenerateCodes(needsRoute && route ? route : "subscription")}
              className="font-semibold text-brand-700 hover:underline"
            >
              {isZh ? "去生成卡密" : "Generate codes"}
            </button>
          )}
        </div>

        <Button
          type="submit"
          disabled={!canGrant}
          className="w-full sm:w-auto rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
        >
          {granting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
          {isZh ? `授权（消耗 1 张${passLabel}）` : `Grant (uses 1 ${passLabel} code)`}
        </Button>
      </form>

      {grants.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-gray-700">{isZh ? "最近授权" : "Recent grants"}</h3>
          <ul className="mt-2 divide-y divide-gray-100 max-h-72 overflow-y-auto">
            {grants.map((grant) => (
              <li key={grant.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 truncate">
                    @{grant.username || (isZh ? "已注销用户" : "deleted user")}
                    <span className="text-gray-500 font-normal">
                      {" · "}
                      {getPassLabel(grant.passType, isZh)}
                      {grant.routeName ? ` · ${grant.routeName}` : ""}
                    </span>
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {formatDate(grant.createdAt)}
                    {grant.expiresAt &&
                      (isZh ? ` · 到期 ${formatDate(grant.expiresAt)}` : ` · ends ${formatDate(grant.expiresAt)}`)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
