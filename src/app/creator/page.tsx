"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { getCreatorHref } from "@/lib/creators";
import { getPassLabel, type PassType } from "@/lib/access";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore, getAuth0UiLocale } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import GrantAccessPanel from "@/components/GrantAccessPanel";
import { PageGuide } from "@/components/PageGuide";
import { BookOpen, Check, Coins, Copy, Download, ExternalLink, KeyRound, Loader2, Plus, Save } from "lucide-react";

interface StudioRoute {
  id: number;
  name: string;
  isPublic: boolean;
  isCodeGated: boolean;
  views: number;
  redeemedCount: number;
  avgRating: number;
  reviewCount: number;
  unusedDayCodes: number;
  unusedPermCodes: number;
  usedCodes: number;
}

interface CreatorProfile {
  displayName?: string;
  bio?: string;
  contactInfo?: string;
}

interface SubscriptionStats {
  unusedCodes: number;
  usedCodes: number;
  activeSubscribers: number;
}

/** What the code dialog is open for: one route, or the subscription to all of them */
type CodeTarget = StudioRoute | "subscription";

const getCodesPath = (target: CodeTarget) =>
  target === "subscription" ? "/api/creator/subscription-codes" : `/api/creator/guides/${target.id}/codes`;

interface Dashboard {
  creatorId: string;
  subscription: SubscriptionStats;
  profile: CreatorProfile | null;
  balance: number;
  /** Credits used by one code of each type */
  codeCosts: Record<PassType, number>;
  summary: {
    totalRedeemed: number;
    totalUnusedCodes: number;
    codeGatedGuides: number;
  };
  guides: StudioRoute[];
}

interface UnlockCode {
  id: number;
  code: string;
  passType: PassType;
  usedBy: string | null;
  usedAt: string | null;
  note: string | null;
  createdAt: string;
}

const MAX_CODES_PER_BATCH = 200;
const ROUTE_PASS_TYPES: PassType[] = ["1day", "permanent"];

// Quote every cell and neutralize leading formula characters so notes cannot run in Excel
function toCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function AccessCodesPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [profile, setProfile] = useState({ displayName: "", bio: "", contactInfo: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfile, setSavedProfile] = useState({ displayName: "", bio: "", contactInfo: "" });

  const [target, setTarget] = useState<CodeTarget | null>(null);
  const [codes, setCodes] = useState<UnlockCode[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  const [routePassType, setRoutePassType] = useState<PassType>("1day");
  // Small default: a permanent card costs 6 credits each, so 10 would quietly spend 60
  const [count, setCount] = useState("3");
  const [gateAcknowledged, setGateAcknowledged] = useState(false);
  const [confirmSpend, setConfirmSpend] = useState(false);
  const [note, setNote] = useState("");
  const [minting, setMinting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  /** Bumped after codes are generated, so the grant panel reloads what is left */
  const [codesVersion, setCodesVersion] = useState(0);
  const handledQueryRef = useRef(false);

  const ensureToken = useCallback(async () => {
    if (useAuthStore.getState().token) return;
    useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
  }, [getAccessTokenSilently]);

  const fetchDashboard = useCallback(async (): Promise<Dashboard | null> => {
    try {
      await ensureToken();
      const res = await http.get<{ data: Dashboard }>("/api/creator/dashboard");
      setDashboard(res.data);
      setLoadFailed(false);
      return res.data;
    } catch (err) {
      console.error("Failed to load access codes page:", err);
      setLoadFailed(true);
      return null;
    }
  }, [ensureToken]);

  const loadCodes = useCallback(
    async (codeTarget: CodeTarget) => {
      setCodesLoading(true);
      try {
        await ensureToken();
        const res = await http.get<{ data: UnlockCode[] }>(getCodesPath(codeTarget));
        setCodes(res.data || []);
      } catch (err) {
        console.error("Failed to load codes:", err);
        toast.error(isZh ? "加载分享码失败" : "Failed to load codes");
      } finally {
        setCodesLoading(false);
      }
    },
    [ensureToken, isZh]
  );

  const openCodes = useCallback(
    (codeTarget: CodeTarget) => {
      setTarget(codeTarget);
      setCodes([]);
      setNote("");
      loadCodes(codeTarget);
    },
    [loadCodes]
  );

  useEffect(() => {
    if (isLoading || !isAuthenticated || handledQueryRef.current) return;
    handledQueryRef.current = true;

    const routeId = Number(new URLSearchParams(window.location.search).get("guide"));
    fetchDashboard().then((data) => {
      if (!data) return;
      const loaded = {
        displayName: data.profile?.displayName || "",
        bio: data.profile?.bio || "",
        contactInfo: data.profile?.contactInfo || "",
      };
      setProfile(loaded);
      setSavedProfile(loaded);
      const route = data.guides.find((g) => g.id === routeId);
      if (route) openCodes(route);
    });
  }, [isLoading, isAuthenticated, fetchDashboard, openCodes]);

  const activeRoute = target === "subscription" ? null : target;
  const passType = target === "subscription" ? "creator_month" : routePassType;
  const targetName = activeRoute?.name || getPassLabel("creator_month", isZh);
  const balance = dashboard?.balance ?? 0;
  const parsedCount = Number(count);
  const isCountValid =
    Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= MAX_CODES_PER_BATCH;
  const cost = dashboard && isCountValid ? parsedCount * dashboard.codeCosts[passType] : 0;
  const isShort = isCountValid && cost > balance;
  /** Spends this large ask for a second click */
  const BIG_SPEND = 20;
  const needsGateAck = Boolean(activeRoute && !activeRoute.isCodeGated);
  const profileDirty =
    profile.displayName !== savedProfile.displayName ||
    profile.bio !== savedProfile.bio ||
    profile.contactInfo !== savedProfile.contactInfo;

  // Any change to what is being minted asks again
  useEffect(() => {
    setConfirmSpend(false);
  }, [count, passType, target]);
  useEffect(() => {
    setGateAcknowledged(false);
  }, [target]);

  // Leaving with an unsaved profile asks first
  useEffect(() => {
    if (!profileDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [profileDirty]);

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !isCountValid || isShort) return;
    if (needsGateAck && !gateAcknowledged) return;
    if (cost >= BIG_SPEND && !confirmSpend) {
      setConfirmSpend(true);
      return;
    }
    setConfirmSpend(false);
    setMinting(true);
    try {
      await ensureToken();
      const res = await http.post<{ data: UnlockCode[] }>(getCodesPath(target), {
        passType,
        count: parsedCount,
        note: note.trim(),
      });
      toast.success(isZh ? `已生成 ${res.data.length} 个分享码` : `Generated ${res.data.length} codes`);
      setNote("");
      if (activeRoute) setTarget({ ...activeRoute, isCodeGated: true, isPublic: true });
      setCodesVersion((v) => v + 1);
      await Promise.all([loadCodes(target), fetchDashboard()]);
    } catch (err) {
      console.error("Failed to generate codes:", err);
      if (err instanceof HttpError && err.status === 402) {
        toast.error(isZh ? "积分不足，请先购买积分" : "Not enough credits. Buy credits first");
        fetchDashboard();
      } else {
        toast.error(isZh ? "生成失败，积分未扣除" : "Failed to generate codes. No credits were used");
      }
    } finally {
      setMinting(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast.error(isZh ? "复制失败" : "Copy failed");
    }
  };

  const unusedCodes = codes.filter((c) => !c.usedBy);
  const fileBase = `planpingo-${activeRoute?.id ?? "subscription"}-codes`;

  const handleExportTxt = () =>
    downloadFile(`${fileBase}.txt`, unusedCodes.map((c) => c.code).join("\n"), "text/plain");

  const handleExportCsv = () => {
    const header = isZh
      ? ["分享码", "路线", "类型", "备注", "状态", "生成时间", "兑换时间"]
      : ["Code", "Route", "Type", "Note", "Status", "Created", "Redeemed"];
    const rows = codes.map((c) => [
      c.code,
      activeRoute?.name || (isZh ? "全部公开路线" : "All public routes"),
      getPassLabel(c.passType, isZh),
      c.note || "",
      c.usedBy ? (isZh ? "已使用" : "Used") : isZh ? "未使用" : "Unused",
      c.createdAt,
      c.usedAt || "",
    ]);
    const csv = [header, ...rows].map((row) => row.map(toCsvCell).join(",")).join("\r\n");
    // The BOM lets Excel detect UTF-8, otherwise Chinese text is garbled
    downloadFile(`${fileBase}.csv`, `﻿${csv}`, "text/csv");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await ensureToken();
      await http.put("/api/creator/profile", profile);
      setSavedProfile(profile);
      toast.success(isZh ? "资料已保存" : "Profile saved");
    } catch (err) {
      console.error("Failed to save profile:", err);
      toast.error(isZh ? "保存失败，请重试" : "Failed to save, please try again");
    } finally {
      setSavingProfile(false);
    }
  };

  if (!isLoading && !isAuthenticated) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-bold text-gray-900">
          {isZh ? "登录后管理分享码" : "Sign in to manage access codes"}
        </h1>
        <Button
          onClick={() =>
            loginWithRedirect({
              appState: { returnTo: `${window.location.pathname}${window.location.search}` },
              authorizationParams: { ui_locales: getAuth0UiLocale(language) },
            })
          }
          className="bg-brand-600 hover:bg-brand-700 text-white rounded-xl px-6"
        >
          {isZh ? "登录" : "Sign in"}
        </Button>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-4">
        {loadFailed ? (
          <>
            <p className="text-sm text-gray-600">{isZh ? "加载失败" : "Could not load your access codes"}</p>
            <Button variant="outline" className="rounded-xl" onClick={() => fetchDashboard()}>
              {isZh ? "重试" : "Try again"}
            </Button>
          </>
        ) : (
          <Loader2 className="w-10 h-10 text-brand-600 animate-spin" />
        )}
      </div>
    );
  }

  const { codeCosts, creatorId, guides, subscription, summary } = dashboard;
  const canSellSubscription = guides.some((route) => route.isCodeGated && route.isPublic);
  const totalViews = guides.reduce((sum, route) => sum + (route.views || 0), 0);
  const hasPublicRoute = guides.some((route) => route.isPublic);

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-gray-900">{isZh ? "分享码管理" : "Access codes"}</h1>
            <p className="text-sm text-gray-600 mt-1.5">
              {isZh
                ? `${summary.codeGatedGuides} 条凭码路线 · ${totalViews} 次浏览 · ${summary.totalRedeemed} 人已兑换 · ${summary.totalUnusedCodes} 个码未使用`
                : `${summary.codeGatedGuides} code-gated routes · ${totalViews} views · ${summary.totalRedeemed} redeemed · ${summary.totalUnusedCodes} unused codes`}
            </p>
          </div>
          <Button asChild variant="outline" className="rounded-xl">
            <Link href="/packets">
              {isZh ? "管理我的行程" : "My plans"}
            </Link>
          </Button>
        </header>

        <PageGuide page="creator" />

        {/* Readers buy codes through the contact; without one they have no way to reach you */}
        {guides.some((g) => g.isCodeGated && g.isPublic) && !savedProfile.contactInfo.trim() && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {isZh
              ? "你还没填联系方式，读者看到凭码路线后找不到你买码。"
              : "You have no contact yet, so readers of your code-gated routes cannot reach you for a code."}{" "}
            <a href="#profile-heading" className="font-semibold underline underline-offset-2">
              {isZh ? "去填写" : "Add one"}
            </a>
          </p>
        )}

        <section aria-labelledby="routes-heading" className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6">
          <h2 id="routes-heading" className="text-lg font-bold text-gray-900">
            {isZh ? "我的路线和分享码" : "My routes and codes"}
          </h2>
          {guides.length === 0 ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-gray-600">
                {isZh
                  ? "分享码是给路线用的：先做一条路线，再回来为它生成分享码。"
                  : "Codes belong to routes: make a route first, then come back to create codes for it."}
              </p>
              <Button asChild className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold">
                <Link href="/createTravelPlan">{isZh ? "创建第一条路线" : "Create your first route"}</Link>
              </Button>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {guides.map((route) => (
                <li key={route.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-gray-900 truncate">{route.name}</span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0",
                          route.isCodeGated
                            ? "bg-brand-100 text-brand-800"
                            : route.isPublic
                            ? "bg-gray-100 text-gray-700"
                            : "bg-gray-100 text-gray-600"
                        )}
                      >
                        {route.isCodeGated
                          ? isZh
                            ? "凭码解锁"
                            : "Code-Gated"
                          : route.isPublic
                          ? isZh
                            ? "免费公开"
                            : "Public"
                          : isZh
                          ? "私密"
                          : "Private"}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {isZh
                        ? `${route.views} 次浏览 · ${route.redeemedCount} 人兑换 · 未使用：1 日码 ${route.unusedDayCodes}，永久卡 ${route.unusedPermCodes}`
                        : `${route.views} views · ${route.redeemedCount} redeemed · Unused: ${route.unusedDayCodes} 1-day, ${route.unusedPermCodes} permanent`}
                      {route.reviewCount > 0 && ` · ★ ${route.avgRating} (${route.reviewCount})`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openCodes(route)}
                      className="h-10 rounded-xl border-brand-200 text-brand-700 hover:bg-brand-50"
                    >
                      <KeyRound className="w-4 h-4 mr-1.5" />
                      {isZh ? "管理分享码" : "Manage codes"}
                    </Button>
                    {route.isPublic && (
                      <Link
                        href={`/travelPlans/${route.id}`}
                        aria-label={isZh ? "打开路线页面" : "Open route page"}
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-500 hover:text-brand-700 hover:bg-brand-50"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <GrantAccessPanel
          routes={guides.map((route) => ({ id: route.id, name: route.name }))}
          isZh={isZh}
          ensureToken={ensureToken}
          codesVersion={codesVersion}
          onGranted={() => fetchDashboard()}
          onGenerateCodes={(grantTarget) => {
            if (grantTarget === "subscription") {
              openCodes("subscription");
              return;
            }
            const route = guides.find((g) => g.id === grantTarget.id);
            if (route) openCodes(route);
          }}
        />

        <section
          aria-labelledby="subscription-heading"
          className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="min-w-0">
            <h2 id="subscription-heading" className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-brand-600" aria-hidden="true" />
              {isZh ? "阅读订阅" : "Reader passes"}
            </h2>
            <p className="text-sm text-gray-600 mt-1">
              {isZh
                ? "一个码解锁你的全部公开路线，有效期 30 天。"
                : "One code opens all your public routes for 30 days."}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {isZh
                ? `${subscription.activeSubscribers} 人订阅中 · ${subscription.usedCodes} 个码已兑换 · ${subscription.unusedCodes} 个未使用`
                : `${subscription.activeSubscribers} active · ${subscription.usedCodes} redeemed · ${subscription.unusedCodes} unused`}
            </p>
            {!canSellSubscription && (
              <p className="text-xs text-amber-800 mt-1.5">
                {isZh
                  ? "需要先有一条公开的「凭码解锁」路线，才能生成阅读订阅码。"
                  : "Publish a code-gated route first to create subscription codes."}
              </p>
            )}
          </div>
          <Button
            onClick={() => openCodes("subscription")}
            disabled={!canSellSubscription && subscription.unusedCodes + subscription.usedCodes === 0}
            className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white flex-shrink-0"
          >
            <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
            {isZh ? "管理阅读订阅码" : "Manage codes"}
          </Button>
        </section>

        <section
          aria-labelledby="credits-heading"
          className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <h2 id="credits-heading" className="text-sm font-semibold text-gray-700">
              {isZh ? "剩余积分" : "Credits left"}
            </h2>
            <p className="text-2xl font-extrabold text-gray-900 mt-1 tabular-nums">{balance}</p>
            <p className="text-sm text-gray-500 mt-1">
              {isZh
                ? `1 日码每个 ${codeCosts["1day"]} 积分，永久卡每个 ${codeCosts.permanent} 积分，阅读订阅码每个 ${codeCosts.creator_month} 积分`
                : `Credits per code: ${codeCosts["1day"]} for 1-day, ${codeCosts.permanent} for permanent, ${codeCosts.creator_month} for subscription`}
            </p>
          </div>
          <Button asChild variant="outline" className="w-full sm:w-auto rounded-xl">
            <Link href="/credits">
              <Coins className="w-4 h-4 mr-1.5" aria-hidden="true" />
              {isZh ? "购买积分" : "Buy credits"}
            </Link>
          </Button>
        </section>


        <section aria-labelledby="profile-heading" className="rounded-3xl bg-white border border-brand-100 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="profile-heading" className="text-lg font-bold text-gray-900">
              {isZh ? "创作者名片" : "Creator profile"}
            </h2>
            {hasPublicRoute ? (
              <Link
                href={getCreatorHref({ id: creatorId })}
                className="tap-area inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
              >
                {isZh ? "查看我的主页" : "View my page"}
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="text-xs text-gray-500">
                {isZh ? "公开一条路线后，你的主页才会对外显示" : "Your page goes live once a route is public"}
              </span>
            )}
          </div>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4 max-w-2xl">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">{isZh ? "昵称" : "Display name"}</Label>
              <Input
                id="profile-name"
                value={profile.displayName}
                maxLength={80}
                onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                className="rounded-xl"
              />
              <p className="text-xs text-gray-500">
                {isZh
                  ? "显示在你的每条路线上，点开是你的主页。不填则显示为「旅行创作者」。"
                  : "Shown on each of your routes and links to your page. Left empty, it reads “Travel creator”."}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-contact">
                {isZh ? "默认联系方式（所有登录用户可见）" : "Default contact (visible to all signed-in users)"}
              </Label>
              <Input
                id="profile-contact"
                value={profile.contactInfo}
                maxLength={160}
                placeholder={isZh ? "例如：微信 planpingo / 小红书号" : "e.g. WeChat, Instagram or email"}
                onChange={(e) => setProfile({ ...profile, contactInfo: e.target.value })}
                className="rounded-xl"
              />
              <p className="text-xs text-gray-500">
                {isZh
                  ? "显示在你的创作者主页和路线上，读者通过它联系你购买分享码 / 阅读订阅码；路线没有单独填写联系方式时也显示这一项。"
                  : "Shown on your creator page and routes so readers can contact you to buy codes; also used when a route has no contact of its own."}
              </p>
              <p className="text-xs text-amber-700">
                {isZh
                  ? "会公开给所有登录用户（未登录访客看不到），请注意隐私，不要填写身份证号、家庭住址等敏感信息。"
                  : "Visible to every signed-in user (not to visitors who are signed out). Mind your privacy: don't enter ID numbers, home addresses or other sensitive details."}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-bio">{isZh ? "简介" : "Bio"}</Label>
              <Textarea
                id="profile-bio"
                rows={3}
                value={profile.bio}
                onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                className="rounded-xl"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={savingProfile || !profileDirty}
                variant={profileDirty ? "default" : "outline"}
                className={cn("rounded-xl", profileDirty && "bg-brand-600 hover:bg-brand-700 text-white")}
              >
                {savingProfile ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
                {isZh ? "保存名片" : "Save profile"}
              </Button>
              {profileDirty && (
                <span className="text-sm text-amber-800" role="status">
                  {isZh ? "有未保存的修改" : "Unsaved changes"}
                </span>
              )}
            </div>
          </form>
        </section>
      </div>

      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="sm:max-w-xl rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold pr-6 break-words">{targetName}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleMint} className="space-y-4">
            {!activeRoute && (
              <p className="text-sm text-gray-600 leading-relaxed">
                {isZh
                  ? `每个码 ${codeCosts.creator_month} 积分。读者兑换后 30 天内可查看你的全部公开路线，包括期间新发布的，但不能保存副本；再兑换一个会在剩余时间上顺延 30 天。`
                  : `${codeCosts.creator_month} credits per code. Readers can view all your public routes for 30 days, including new ones, but cannot save copies. Another code adds 30 days.`}
              </p>
            )}
            {activeRoute && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={isZh ? "分享码类型" : "Code type"}>
              {ROUTE_PASS_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={passType === type}
                  onClick={() => setRoutePassType(type)}
                  className={cn(
                    "rounded-2xl border-2 p-3 text-left transition-colors",
                    passType === type ? "border-brand-500 bg-brand-50/50" : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <span className="block text-sm font-bold text-gray-900">{getPassLabel(type, isZh)}</span>
                  <span className="block text-xs text-gray-600 mt-1 leading-snug">
                    {type === "1day"
                      ? isZh
                        ? "读者兑换后可看这条路线 24 小时"
                        : "Readers can view this route for 24 hours"
                      : isZh
                      ? "读者一直可看，还能保存一份副本"
                      : "Readers keep access and can save a copy"}
                  </span>
                  <span className="block text-xs text-gray-500 mt-1">
                    {isZh
                      ? `每个 ${codeCosts[type]} 积分`
                      : `${codeCosts[type]} ${codeCosts[type] === 1 ? "credit" : "credits"} each`}
                  </span>
                </button>
              ))}
            </div>
            )}

            <div className="grid grid-cols-[110px_1fr] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="mint-count">{isZh ? "数量" : "Quantity"}</Label>
                <Input
                  id="mint-count"
                  type="number"
                  min={1}
                  max={MAX_CODES_PER_BATCH}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mint-note">{isZh ? "备注（选填）" : "Note (optional)"}</Label>
                <Input
                  id="mint-note"
                  value={note}
                  maxLength={100}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={isZh ? "例如：小红书第 1 批" : "e.g. Newsletter batch 1"}
                  className="rounded-xl"
                />
              </div>
            </div>

            {needsGateAck && (
              <label className="flex items-start gap-2.5 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gateAcknowledged}
                  onChange={(e) => setGateAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 accent-brand-600"
                />
                <span>
                  {isZh
                    ? `我知道：生成后，这条路线会改为「凭码解锁」并展示在精选路线；没有码的人只能看到简介和评价${
                        activeRoute?.isPublic ? "，原来的免费链接会失效" : ""
                      }。`
                    : `I understand: this route becomes code-gated and listed in Routes. People without a code only see its summary and reviews${
                        activeRoute?.isPublic ? ", and the old free link stops working" : ""
                      }.`}
                </span>
              </label>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className={cn("text-sm", isShort || !isCountValid ? "text-red-600" : "text-gray-600")} role="status">
                {!isCountValid
                  ? isZh
                    ? `数量需为 1 到 ${MAX_CODES_PER_BATCH}`
                    : `Enter 1 to ${MAX_CODES_PER_BATCH}`
                  : isShort
                  ? isZh
                    ? `需要 ${cost} 积分，还差 ${cost - balance} `
                    : `Needs ${cost} credits, ${cost - balance} short `
                  : isZh
                  ? `将扣除 ${cost} 积分，剩余 ${balance - cost}`
                  : `Uses ${cost} credits, ${balance - cost} left`}
                {isShort && (
                  <Link href="/credits" className="font-semibold text-brand-700 hover:underline">
                    {isZh ? "购买积分" : "Buy credits"}
                  </Link>
                )}
              </p>
              <Button
                type="submit"
                disabled={
                  minting ||
                  !isCountValid ||
                  isShort ||
                  (!activeRoute && !canSellSubscription) ||
                  (needsGateAck && !gateAcknowledged)
                }
                className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
              >
                {minting ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Plus className="w-4 h-4 mr-1.5" />}
                {confirmSpend
                  ? isZh
                    ? `确认扣除 ${cost} 积分`
                    : `Confirm: use ${cost} credits`
                  : isZh
                  ? "生成分享码"
                  : "Generate codes"}
              </Button>
            </div>
          </form>

          <div className="border-t border-gray-100 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-600">
                {isZh ? `共 ${codes.length} 个，${unusedCodes.length} 个未使用` : `${unusedCodes.length} unused of ${codes.length}`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unusedCodes.length === 0}
                  onClick={() => handleCopy(unusedCodes.map((c) => c.code).join("\n"), "all")}
                  className="rounded-xl"
                >
                  {copied === "all" ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
                  {isZh ? "复制未使用" : "Copy unused"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unusedCodes.length === 0}
                  onClick={handleExportTxt}
                  title={isZh ? "仅未使用的码，每行一个" : "Unused codes only, one per line"}
                  className="rounded-xl"
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  TXT
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={codes.length === 0}
                  onClick={handleExportCsv}
                  title={isZh ? "全部码及状态" : "All codes with status"}
                  className="rounded-xl"
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  CSV
                </Button>
              </div>
            </div>

            {codesLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
              </div>
            ) : codes.length === 0 ? (
              <p className="text-center py-6 text-sm text-gray-500">
                {isZh ? "还没有生成过分享码" : "No codes generated yet"}
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
                {codes.map((c) => (
                  <li key={c.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <code className={cn("font-mono font-bold", c.usedBy ? "text-gray-400 line-through" : "text-gray-900")}>
                        {c.code}
                      </code>
                      <p className="text-xs text-gray-500 truncate">
                        {getPassLabel(c.passType, isZh)}
                        {c.note && ` · ${c.note}`}
                      </p>
                    </div>
                    {c.usedBy ? (
                      <span className="text-xs text-gray-500 flex-shrink-0 text-right">
                        {isZh ? "已使用" : "Used"}
                        {c.usedAt && (
                          <span className="block">
                            {new Date(c.usedAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                          </span>
                        )}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCopy(c.code, c.code)}
                        aria-label={isZh ? `复制 ${c.code}` : `Copy ${c.code}`}
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-brand-700 hover:bg-brand-50 flex-shrink-0"
                      >
                        {copied === c.code ? <Check className="w-4 h-4 text-brand-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
