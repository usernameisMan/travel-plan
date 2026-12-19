"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { http, HttpError } from "@/lib/http";
import { getCodeTypeName, MINTABLE_PASS_TYPES, type PassType } from "@/lib/access";
import { wasCodeHandedOut } from "@/lib/handedOutCodes";
import { toast } from "@/components/ui/toaster";
import { CodeTag, JournalButton } from "@/components/journal";
import { PassTypePicker } from "@/components/PassTypePicker";
import { cn } from "@/lib/utils";
import { UserCheck, UserPlus, X } from "lucide-react";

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
  /** "7day" is missing from a backend that predates the 7-day pass */
  routes: Record<string, { "7day"?: number; "1day": number; permanent: number }>;
}

/** The fields of a code this panel needs to say which one a grant will use */
interface CodeRow {
  id: number;
  code: string;
  passType: PassType;
  usedBy: string | null;
  note: string | null;
  createdAt: string;
}

export interface GenerateCodesPreset {
  passType: PassType;
  /** One code kept for a grant: the server uses the newest unused code, so a fresh one is the one used */
  forGrant?: boolean;
}

interface Props {
  routes: GrantRoute[];
  isZh: boolean;
  /** Makes sure the auth token is in the store before a request */
  ensureToken: () => Promise<void>;
  /** Opens code generation for a route, or for subscription codes */
  onGenerateCodes: (target: GrantRoute | "subscription", preset?: GenerateCodesPreset) => void;
  /** Called after a grant used up a code, so the page can refresh its own counts */
  onGranted: () => void;
  /** Bumped by the page whenever codes were generated, to reload what is left */
  codesVersion: number;
}

// Only the pass that can still be created is offered; unused codes of retired types stay usable as codes
const PASS_TYPES: PassType[] = MINTABLE_PASS_TYPES;
const USERNAME_PATTERN = /^[A-Za-z0-9_一-龥]{2,20}$/;

const SECTION = "j-paper p-5 sm:p-7 scroll-mt-20";
const FIELD_LABEL = "block text-sm font-bold text-ink";
const TEXT_LINK =
  "tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep";

const cleanUsername = (raw: string) => raw.trim().replace(/^@/, "");

export default function GrantAccessPanel({ routes, isZh, ensureToken, onGenerateCodes, onGranted, codesVersion }: Props) {
  const [username, setUsername] = useState("");
  const [passType, setPassType] = useState<PassType>("7day");
  const [routeId, setRouteId] = useState<number | null>(routes[0]?.id ?? null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [grants, setGrants] = useState<GrantRecord[]>([]);
  const [remaining, setRemaining] = useState<RemainingCodes | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [granting, setGranting] = useState(false);
  const [addingFriend, setAddingFriend] = useState(false);
  /** The person found for the typed username, shown for a last check before a code is used up */
  const [confirming, setConfirming] = useState<Friend | null>(null);
  /** The code the next grant will use up, so the creator can tell whether it was already sold */
  const [nextCode, setNextCode] = useState<CodeRow | null>(null);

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
    const counts = remaining.routes[String(route.id)];
    if (!counts) return 0;
    if (passType === "7day" || passType === "1day") return counts[passType] ?? 0;
    return counts.permanent;
  }, [remaining, passType, route]);

  // Anything changed after the check needs a new check
  useEffect(() => {
    setConfirming(null);
  }, [username, passType, routeId]);

  const routeIdForCodes = route?.id ?? null;
  // Mirrors findUnusedCode on the server: the newest unused code of this type is the one a grant takes
  useEffect(() => {
    setNextCode(null);
    if (!left) return;
    if (needsRoute && routeIdForCodes === null) return;
    let cancelled = false;
    (async () => {
      try {
        await ensureToken();
        const path =
          passType === "creator_month" ? "/api/creator/subscription-codes" : `/api/creator/guides/${routeIdForCodes}/codes`;
        const res = await http.get<{ data: CodeRow[] }>(path);
        const newest = (res.data || [])
          .filter((c) => !c.usedBy && c.passType === passType)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id)[0];
        if (!cancelled) setNextCode(newest ?? null);
      } catch (err) {
        // Only a hint; the grant itself still works
        console.warn("Failed to load the next code for a grant:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [left, needsRoute, routeIdForCodes, passType, ensureToken]);

  const target = cleanUsername(username);
  const isUsernameValid = USERNAME_PATTERN.test(target);
  const canGrant = isUsernameValid && (!needsRoute || route !== null) && (left ?? 0) > 0 && !granting;
  const passLabel = getCodeTypeName(passType, isZh);
  const nextCodeHandedOut = nextCode ? wasCodeHandedOut(nextCode.code) : false;
  const hasAnyCode =
    remaining === null ||
    remaining.subscription > 0 ||
    Object.values(remaining.routes).some((counts) => (counts["7day"] ?? 0) > 0);

  const errorMessage = (err: unknown, fallback: string) =>
    err instanceof HttpError && typeof err.body?.message === "string" ? err.body.message : fallback;

  // First step: look the username up and show who it is. A typo can match a real stranger.
  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGrant) return;
    setGranting(true);
    try {
      await ensureToken();
      const res = await http.get<{ data: Friend & { isSelf: boolean } }>(
        `/api/users/lookup?username=${encodeURIComponent(target)}`
      );
      if (res.data.isSelf) {
        toast.error(isZh ? "不能授权给自己" : "You cannot grant access to yourself");
        return;
      }
      setConfirming({ username: res.data.username, displayName: res.data.displayName });
    } catch (err) {
      toast.error(
        err instanceof HttpError && err.status === 404
          ? isZh
            ? "没有找到这个用户名，请让对方在个人中心查看自己的用户名"
            : "No user with that username. They can find theirs on their profile page"
          : isZh
          ? "查询失败，请重试"
          : "Lookup failed, please try again"
      );
    } finally {
      setGranting(false);
    }
  };

  const handleGrant = async () => {
    if (!confirming || !canGrant) return;
    setGranting(true);
    try {
      await ensureToken();
      const res = await http.post<{ data: { grants: GrantRecord[]; remaining: RemainingCodes }; message?: string }>(
        "/api/creator/grants",
        { username: confirming.username, passType, packetId: route?.id ?? null }
      );
      setGrants(res.data.grants);
      setRemaining(res.data.remaining);
      toast.success(
        res.message || (isZh ? `已授权给 ${confirming.username}` : `Access granted to ${confirming.username}`)
      );
      setUsername("");
      setConfirming(null);
      onGranted();
    } catch (err) {
      console.error("Grant failed:", err);
      // The server explains refusals; for anything else the outcome is unknown, so show the latest state
      const refused = err instanceof HttpError && err.status >= 400 && err.status < 500;
      toast.error(
        refused
          ? errorMessage(err, isZh ? "授权失败，分享码未消耗" : "Grant failed. No code was used")
          : isZh
          ? "授权结果未知，已刷新授权记录和未使用的码，请确认后再操作"
          : "Not sure the grant went through. Check the refreshed list before trying again"
      );
      load();
      onGranted();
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
      // Friends are only a contact list, so adding them back restores everything
      toast.info(isZh ? `已删除好友 @${friend.username}` : `Removed @${friend.username}`, {
        actionLabel: isZh ? "撤销" : "Undo",
        duration: 6000,
        onAction: async () => {
          try {
            await ensureToken();
            const restored = await http.post<{ data: Friend[] }>("/api/friends", { username: friend.username });
            setFriends(restored.data);
          } catch (undoErr) {
            console.error("Undo remove friend failed:", undoErr);
            toast.error(isZh ? "撤销失败，请重新添加" : "Could not undo. Add them again");
          }
        },
      });
    } catch (err) {
      console.error("Remove friend failed:", err);
      toast.error(isZh ? "删除失败，请重试" : "Could not remove friend");
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(isZh ? "zh-CN" : "en-US", { dateStyle: "short", timeStyle: "short" });

  const renderGrants = () => (
    <div className="mt-6">
      <h3 className="text-sm font-bold text-ink">{isZh ? "最近授权" : "Recent grants"}</h3>
      <ul className="mt-2 divide-y-[1.5px] divide-dashed divide-ink/15 max-h-72 overflow-y-auto">
        {grants.map((grant) => (
          <li key={grant.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-ink truncate">
                @{grant.username || (isZh ? "已注销用户" : "deleted user")}
                <span className="text-ink-muted font-normal">
                  {" · "}
                  {getCodeTypeName(grant.passType, isZh)}
                  {grant.routeName ? ` · ${grant.routeName}` : ""}
                </span>
              </p>
              <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                {formatDate(grant.createdAt)}
                {grant.expiresAt &&
                  (isZh ? ` · 到期 ${formatDate(grant.expiresAt)}` : ` · ends ${formatDate(grant.expiresAt)}`)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  if (routes.length === 0) {
    return (
      <section aria-labelledby="grants-heading" className={SECTION}>
        <h2 id="grants-heading" className="font-display text-2xl text-ink flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-mint-deep" aria-hidden="true" />
          {isZh ? "授权用户" : "Grant access"}
        </h2>
        <p className="text-sm text-ink-soft mt-1.5 max-w-prose">
          {isZh
            ? "有了路线和分享码之后，可以在这里输入对方用户名直接授权。"
            : "Once you have a route and codes, you can grant access here by username."}
        </p>
      </section>
    );
  }

  // Nothing to grant with yet: one line and the way forward instead of a form that cannot be used
  if (!hasAnyCode && !loadFailed) {
    return (
      <section aria-labelledby="grants-heading" className={SECTION}>
        <h2 id="grants-heading" className="font-display text-2xl text-ink flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-mint-deep" aria-hidden="true" />
          {isZh ? "授权用户" : "Grant access"}
        </h2>
        <p className="text-sm text-ink-soft mt-1.5 max-w-prose">
          {isZh
            ? "输入对方用户名就能直接授权，每次用掉一个未使用的分享码。你现在还没有分享码。"
            : "You can grant access by username; each grant uses one unused code. You have no codes yet."}
        </p>
        <a
          href="#routes-heading"
          className={cn(TEXT_LINK, "mt-2 inline-flex items-center text-sm")}
        >
          {isZh ? "先为一条路线生成分享码" : "Generate codes for a route first"}
        </a>
        {grants.length > 0 && renderGrants()}
      </section>
    );
  }

  return (
    <section aria-labelledby="grants-heading" className={SECTION}>
      <h2 id="grants-heading" className="font-display text-2xl text-ink flex items-center gap-2">
        <UserCheck className="w-5 h-5 text-mint-deep" aria-hidden="true" />
        {isZh ? "授权用户" : "Grant access"}
      </h2>
      <p className="text-sm text-ink-soft mt-1.5 max-w-prose">
        {isZh
          ? "输入对方的用户名直接授权，不需要加好友，也不用发码。每次授权消耗一个同类型的未使用分享码。"
          : "Enter someone's username to give them access directly. No friend request or code needed; each grant uses one unused code of that type."}
      </p>

      {loadFailed && (
        <p className="text-sm text-peach-deep mt-3">
          {isZh ? "授权记录加载失败。" : "Could not load your grants."}{" "}
          <button type="button" onClick={load} className="tap-area font-semibold underline underline-offset-2">
            {isZh ? "重试" : "Try again"}
          </button>
        </p>
      )}

      <form onSubmit={handleCheck} className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="grant-username" className={FIELD_LABEL}>{isZh ? "对方用户名" : "Username"}</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="grant-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isZh ? "例如 xiaoming_2026" : "e.g. alex_travels"}
              maxLength={21}
              autoComplete="off"
              className="j-field text-base sm:text-sm"
              aria-invalid={Boolean(target) && !isUsernameValid}
            />
            <JournalButton
              variant="paper"
              disabled={!isUsernameValid}
              loading={addingFriend}
              onClick={handleAddFriend}
              className="flex-shrink-0"
            >
              {!addingFriend && <UserPlus className="w-4 h-4" aria-hidden="true" />}
              {isZh ? "加为好友" : "Add friend"}
            </JournalButton>
          </div>
          {Boolean(target) && !isUsernameValid && (
            <p className="text-xs text-peach-deep">
              {isZh ? "用户名为 2–20 位字母、数字、下划线或中文" : "2–20 letters, digits, underscores or Chinese characters"}
            </p>
          )}
          {friends.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" aria-label={isZh ? "我的好友" : "Friends"}>
              {friends.map((friend) => (
                <span
                  key={friend.username}
                  className={cn(
                    "inline-flex items-center rounded-full border-[1.5px] bg-paper text-xs text-ink",
                    friend.username.toLowerCase() === target.toLowerCase()
                      ? "border-solid border-ink bg-butter/25"
                      : "border-dashed border-ink/45"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setUsername(friend.username)}
                    className="tap-area pl-3 pr-1.5 py-1 hover:text-ink"
                    title={friend.displayName || friend.username}
                  >
                    @{friend.username}
                    {friend.displayName && friend.displayName !== friend.username && (
                      <span className="text-ink-muted ml-1">{friend.displayName}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveFriend(friend)}
                    aria-label={isZh ? `删除好友 ${friend.username}` : `Remove ${friend.username}`}
                    className="tap-area w-9 h-9 -my-1 flex items-center justify-center text-ink-muted hover:text-peach-deep"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <PassTypePicker
          types={PASS_TYPES}
          value={passType}
          onChange={setPassType}
          isZh={isZh}
          label={isZh ? "授权类型" : "Access type"}
        />

        {needsRoute && (
          <div className="space-y-1.5">
            <label htmlFor="grant-route" className={FIELD_LABEL}>{isZh ? "路线" : "Route"}</label>
            {routes.length === 0 ? (
              <p className="text-sm text-ink-muted">{isZh ? "还没有可以授权的路线。" : "You have no routes to grant yet."}</p>
            ) : (
              <select
                id="grant-route"
                value={routeId ?? ""}
                onChange={(e) => setRouteId(Number(e.target.value))}
                className="j-field text-base sm:text-sm"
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
            "rounded-card border-[1.5px] px-3.5 py-2.5 text-sm text-ink flex flex-wrap items-center justify-between gap-2",
            left === 0 ? "border-butter-deep bg-butter/20" : "border-dashed border-ink/25 bg-mat/50"
          )}
          aria-live="polite"
        >
          <span>
            {left === null
              ? isZh
                ? "正在查询未使用的码…"
                : "Checking codes left…"
              : isZh
              ? (
                  <>
                    {`${needsRoute && route ? `「${route.name}」的` : ""}${passLabel}还剩 `}
                    <span className="font-round text-lg font-semibold tabular-nums">{left}</span>
                    {" 个未使用"}
                  </>
                )
              : (
                  <>
                    <span className="font-round text-lg font-semibold tabular-nums">{left}</span>
                    {` unused: ${passLabel.toLowerCase()}${needsRoute && route ? ` for "${route.name}"` : ""}`}
                  </>
                )}
          </span>
          {left === 0 && (needsRoute ? route : true) && (
            <button
              type="button"
              onClick={() => onGenerateCodes(needsRoute && route ? route : "subscription", { passType })}
              className={TEXT_LINK}
            >
              {isZh ? "去生成分享码" : "Generate codes"}
            </button>
          )}
        </div>

        {nextCode ? (
          <div
            className={cn(
              "rounded-card border-[1.5px] px-3.5 py-2.5 text-xs leading-relaxed",
              nextCodeHandedOut ? "border-butter-deep bg-butter/20 text-ink" : "border-dashed border-ink/25 text-ink-soft"
            )}
          >
            <p>
              {isZh ? "这次授权会用掉最新生成的未使用码 " : "This grant uses your newest unused code "}
              <CodeTag className="px-2 py-0.5 text-xs">{nextCode.code}</CodeTag>
              {nextCode.note && (isZh ? `（备注：${nextCode.note}）` : ` (note: ${nextCode.note})`)}
              {isZh ? "。" : "."}
            </p>
            {nextCodeHandedOut && (
              <p className="mt-1 font-medium">
                {isZh
                  ? "你在这台设备上复制或导出过这个码，它可能已经发给读者了。"
                  : "You copied or exported this code on this device, so it may already be with a reader."}
              </p>
            )}
            <button
              type="button"
              onClick={() => onGenerateCodes(needsRoute && route ? route : "subscription", { passType, forGrant: true })}
              className={cn(TEXT_LINK, "mt-1")}
            >
              {isZh ? "先生成 1 个授权专用码" : "Make 1 code just for this grant"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            {isZh
              ? "授权会用掉最新生成的那个未使用码。已经把码发出去的话，先生成 1 个授权专用码再授权。"
              : "A grant uses your newest unused code. If you have handed codes out, make one code just for the grant first."}
          </p>
        )}

        {confirming ? (
          <div className="rounded-card border-2 border-ink bg-paper p-3.5 space-y-3 shadow-card" role="alertdialog" aria-live="polite">
            <p className="text-sm text-ink">
              {isZh ? "确认授权给 " : "Grant to "}
              <span className="font-bold">@{confirming.username}</span>
              {confirming.displayName && <span className="text-ink-muted">（{confirming.displayName}）</span>}
              {isZh
                ? `？将消耗 1 个 ${passLabel}${route ? `，路线「${route.name}」` : ""}，无法撤回。`
                : `? This uses 1 ${passLabel.toLowerCase()}${route ? ` for "${route.name}"` : ""} and cannot be undone.`}
            </p>
            <div className="flex gap-2">
              <JournalButton variant="primary" onClick={handleGrant} disabled={!canGrant && !granting} loading={granting}>
                {isZh ? "确认授权" : "Confirm"}
              </JournalButton>
              <JournalButton variant="ghost" onClick={() => setConfirming(null)}>
                {isZh ? "取消" : "Cancel"}
              </JournalButton>
            </div>
          </div>
        ) : (
          <JournalButton
            type="submit"
            variant="primary"
            disabled={!canGrant && !granting}
            loading={granting}
            className="w-full sm:w-auto"
          >
            {isZh ? `授权（消耗 1 个 ${passLabel}）` : `Grant (uses 1 ${passLabel.toLowerCase()})`}
          </JournalButton>
        )}
      </form>

      {grants.length > 0 && renderGrants()}
    </section>
  );
}
