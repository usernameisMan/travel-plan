"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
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
import { Check, Copy, Download, ExternalLink, KeyRound, Loader2, Plus, Save } from "lucide-react";

interface CreditPack {
  id: string;
  passType: PassType;
  credits: number;
  priceCny: number;
  priceUsd: number;
  titleZh: string;
  titleEn: string;
}

interface CreditTransaction {
  id: number;
  passType: PassType;
  delta: number;
  txType: string;
  note: string | null;
  createdAt: string;
}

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

interface Dashboard {
  profile: CreatorProfile | null;
  creemEnabled: boolean;
  credits: { dayCredits: number; permCredits: number };
  creditPacks: CreditPack[];
  creditTransactions: CreditTransaction[];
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
const PASS_TYPES: PassType[] = ["1day", "permanent"];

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

export default function CodeStudioPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [profile, setProfile] = useState({ displayName: "", bio: "", contactInfo: "" });
  const [savingProfile, setSavingProfile] = useState(false);

  const [activeRoute, setActiveRoute] = useState<StudioRoute | null>(null);
  const [codes, setCodes] = useState<UnlockCode[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  const [passType, setPassType] = useState<PassType>("1day");
  const [count, setCount] = useState("10");
  const [note, setNote] = useState("");
  const [minting, setMinting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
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
      console.error("Failed to load Code Studio:", err);
      setLoadFailed(true);
      return null;
    }
  }, [ensureToken]);

  const loadCodes = useCallback(
    async (routeId: number) => {
      setCodesLoading(true);
      try {
        await ensureToken();
        const res = await http.get<{ data: UnlockCode[] }>(`/api/creator/guides/${routeId}/codes`);
        setCodes(res.data || []);
      } catch (err) {
        console.error("Failed to load codes:", err);
        toast.error(isZh ? "加载解锁码失败" : "Failed to load codes");
      } finally {
        setCodesLoading(false);
      }
    },
    [ensureToken, isZh]
  );

  const openRoute = useCallback(
    (route: StudioRoute) => {
      setActiveRoute(route);
      setCodes([]);
      setNote("");
      loadCodes(route.id);
    },
    [loadCodes]
  );

  useEffect(() => {
    if (isLoading || !isAuthenticated || handledQueryRef.current) return;
    handledQueryRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const returnedFromCheckout = params.get("paid") === "1";
    const routeId = Number(params.get("guide"));
    if (returnedFromCheckout) {
      window.history.replaceState({}, "", window.location.pathname);
      toast.success(
        isZh ? "支付已提交，额度通常几秒内到账" : "Payment submitted. Credits usually arrive within seconds"
      );
      // Credits are granted by the payment webhook, which can land after the redirect
      [2500, 7000].forEach((delay) => setTimeout(fetchDashboard, delay));
    }

    fetchDashboard().then((data) => {
      if (!data) return;
      setProfile({
        displayName: data.profile?.displayName || "",
        bio: data.profile?.bio || "",
        contactInfo: data.profile?.contactInfo || "",
      });
      const route = data.guides.find((g) => g.id === routeId);
      if (route) openRoute(route);
    });
  }, [isLoading, isAuthenticated, fetchDashboard, openRoute, isZh]);

  const handleBuy = async (pack: CreditPack) => {
    setBuyingPackId(pack.id);
    try {
      await ensureToken();
      const res = await http.post<{ data?: { url?: string } }>("/api/credits/creem-checkout", {
        packId: pack.id,
      });
      if (!res.data?.url) throw new Error("Checkout URL missing");
      window.location.href = res.data.url;
    } catch (err) {
      console.error("Failed to create checkout:", err);
      toast.error(isZh ? "无法创建订单，请稍后重试" : "Could not start checkout, please try again");
      setBuyingPackId(null);
    }
  };

  const balance = dashboard
    ? passType === "1day"
      ? dashboard.credits.dayCredits
      : dashboard.credits.permCredits
    : 0;
  const parsedCount = Number(count);
  const isCountValid =
    Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= MAX_CODES_PER_BATCH;
  const isShort = isCountValid && parsedCount > balance;

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoute || !isCountValid || isShort) return;
    setMinting(true);
    try {
      await ensureToken();
      const res = await http.post<{ data: UnlockCode[] }>(`/api/creator/guides/${activeRoute.id}/codes`, {
        passType,
        count: parsedCount,
        note: note.trim(),
      });
      toast.success(isZh ? `已生成 ${res.data.length} 个解锁码` : `Generated ${res.data.length} codes`);
      setNote("");
      setActiveRoute({ ...activeRoute, isCodeGated: true, isPublic: true });
      await Promise.all([loadCodes(activeRoute.id), fetchDashboard()]);
    } catch (err) {
      console.error("Failed to generate codes:", err);
      if (err instanceof HttpError && err.status === 402) {
        toast.error(isZh ? "额度不足，请先购买额度包" : "Not enough credits. Buy a pack first");
        fetchDashboard();
      } else {
        toast.error(isZh ? "生成失败，额度未扣除" : "Failed to generate codes. No credits were used");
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
  const fileBase = `planpingo-${activeRoute?.id}-codes`;

  const handleExportTxt = () =>
    downloadFile(`${fileBase}.txt`, unusedCodes.map((c) => c.code).join("\n"), "text/plain");

  const handleExportCsv = () => {
    const header = isZh
      ? ["解锁码", "路线", "类型", "备注", "状态", "生成时间", "兑换时间"]
      : ["Code", "Route", "Type", "Note", "Status", "Created", "Redeemed"];
    const rows = codes.map((c) => [
      c.code,
      activeRoute?.name || "",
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
      <div className="w-full h-[calc(100vh-4rem)] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-bold text-gray-900">
          {isZh ? "登录后使用生码工作台" : "Sign in to use Code Studio"}
        </h1>
        <Button
          onClick={() =>
            loginWithRedirect({
              appState: { returnTo: `${window.location.pathname}${window.location.search}` },
              authorizationParams: { ui_locales: getAuth0UiLocale(language) },
            })
          }
          className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl px-6"
        >
          {isZh ? "登录" : "Sign in"}
        </Button>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="w-full h-[calc(100vh-4rem)] flex flex-col items-center justify-center gap-4">
        {loadFailed ? (
          <>
            <p className="text-sm text-gray-600">{isZh ? "工作台加载失败" : "Could not load Code Studio"}</p>
            <Button variant="outline" className="rounded-xl" onClick={() => fetchDashboard()}>
              {isZh ? "重试" : "Try again"}
            </Button>
          </>
        ) : (
          <Loader2 className="w-10 h-10 text-purple-600 animate-spin" />
        )}
      </div>
    );
  }

  const { credits, creditPacks, creditTransactions, guides, summary } = dashboard;
  const creditRows: Array<{ type: PassType; balance: number; desc: string }> = [
    {
      type: "1day",
      balance: credits.dayCredits,
      desc: isZh ? "¥5 / 个，兑换后可查看 24 小时" : "¥5 each, opens a route for 24 hours",
    },
    {
      type: "permanent",
      balance: credits.permCredits,
      desc: isZh ? "¥29.9 / 个，路线永久保存到对方账号" : "¥29.9 each, saves the route for good",
    },
  ];
  const txLabels: Record<string, string> = {
    credit_pack_purchase: isZh ? "购买额度包" : "Credit pack",
    batch_code_mint: isZh ? "生成解锁码" : "Codes generated",
  };

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-gray-900">{isZh ? "生码工作台" : "Code Studio"}</h1>
            <p className="text-sm text-gray-600 mt-1.5">
              {isZh
                ? `${summary.codeGatedGuides} 条凭码路线 · ${summary.totalUnusedCodes} 个码未使用 · ${summary.totalRedeemed} 人已兑换`
                : `${summary.codeGatedGuides} code-gated routes · ${summary.totalUnusedCodes} unused codes · ${summary.totalRedeemed} redeemed`}
            </p>
          </div>
          <Link href="/packets">
            <Button variant="outline" className="rounded-xl">
              {isZh ? "管理我的行程" : "My plans"}
            </Button>
          </Link>
        </header>

        <section aria-labelledby="credits-heading" className="rounded-3xl bg-white border border-purple-100 p-5 sm:p-6">
          <h2 id="credits-heading" className="text-lg font-bold text-gray-900">
            {isZh ? "生码额度" : "Code credits"}
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            {isZh
              ? "生成 1 个码消耗 1 点额度，额度不过期。以人民币计价，结账时折算为美元。"
              : "Each code uses 1 credit. Credits never expire. Priced in CNY and charged in USD."}
          </p>

          <div className="mt-5 divide-y divide-gray-100">
            {creditRows.map((row) => (
              <div key={row.type} className="py-5 first:pt-0 last:pb-0 grid gap-4 lg:grid-cols-[220px_1fr] lg:items-center">
                <div>
                  <p className="text-sm font-semibold text-gray-700">{getPassLabel(row.type, isZh)}</p>
                  <p className="text-3xl font-extrabold text-gray-900 mt-1">
                    {row.balance}
                    <span className="text-sm font-medium text-gray-500 ml-1.5">{isZh ? "点可用" : "available"}</span>
                  </p>
                  <p className="text-xs text-gray-500 mt-1">{row.desc}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {creditPacks
                    .filter((pack) => pack.passType === row.type)
                    .map((pack) => (
                      <button
                        key={pack.id}
                        type="button"
                        disabled={!dashboard.creemEnabled || buyingPackId !== null}
                        onClick={() => handleBuy(pack)}
                        aria-label={isZh ? `购买 ${pack.titleZh}` : `Buy ${pack.titleEn}`}
                        className="rounded-2xl border border-gray-200 hover:border-purple-400 hover:bg-purple-50/50 p-4 text-left transition-colors disabled:opacity-50 disabled:pointer-events-none"
                      >
                        <span className="flex items-center justify-between text-sm font-bold text-gray-900">
                          {isZh ? `${pack.credits} 点` : `${pack.credits} credits`}
                          {buyingPackId === pack.id && <Loader2 className="w-4 h-4 animate-spin text-purple-600" />}
                        </span>
                        <span className="block mt-1 text-base font-extrabold text-purple-700">¥{pack.priceCny}</span>
                        <span className="block text-xs text-gray-500">≈ ${pack.priceUsd.toFixed(2)} USD</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-5 text-xs text-gray-500">
            {dashboard.creemEnabled
              ? isZh
                ? "支付由 Creem 处理。付款或额度问题请联系 "
                : "Payments are processed by Creem. For payment or credit issues, contact "
              : isZh
              ? "在线购买暂未开放，如需额度请联系 "
              : "Online purchase is not available yet. For credits, contact "}
            <a href="mailto:l2025y@foxmail.com" className="font-semibold text-purple-700 hover:underline">
              l2025y@foxmail.com
            </a>
          </p>
        </section>

        <section aria-labelledby="routes-heading" className="rounded-3xl bg-white border border-purple-100 p-5 sm:p-6">
          <h2 id="routes-heading" className="text-lg font-bold text-gray-900">
            {isZh ? "为路线生成解锁码" : "Generate codes for a route"}
          </h2>
          {guides.length === 0 ? (
            <p className="text-sm text-gray-500 mt-3">
              {isZh ? "还没有行程。" : "You have no plans yet."}{" "}
              <Link href="/createTravelPlan" className="font-semibold text-purple-700 hover:underline">
                {isZh ? "创建第一条路线" : "Create your first route"}
              </Link>
            </p>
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
                            ? "bg-purple-100 text-purple-800"
                            : route.isPublic
                            ? "bg-emerald-100 text-emerald-800"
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
                      onClick={() => openRoute(route)}
                      className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white"
                    >
                      <KeyRound className="w-4 h-4 mr-1.5" />
                      {isZh ? "管理解锁码" : "Manage codes"}
                    </Button>
                    {route.isPublic && (
                      <Link
                        href={`/travelPlans/${route.id}`}
                        aria-label={isZh ? "打开路线页面" : "Open route page"}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-gray-500 hover:text-purple-700 hover:bg-purple-50"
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

        <div className="grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="profile-heading" className="rounded-3xl bg-white border border-purple-100 p-5 sm:p-6">
            <h2 id="profile-heading" className="text-lg font-bold text-gray-900">
              {isZh ? "创作者名片" : "Creator profile"}
            </h2>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">{isZh ? "昵称" : "Display name"}</Label>
                <Input
                  id="profile-name"
                  value={profile.displayName}
                  onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-contact">{isZh ? "默认联系方式（公开）" : "Default contact (public)"}</Label>
                <Input
                  id="profile-contact"
                  value={profile.contactInfo}
                  onChange={(e) => setProfile({ ...profile, contactInfo: e.target.value })}
                  className="rounded-xl"
                />
                <p className="text-xs text-gray-500">
                  {isZh ? "路线没有单独填写联系方式时显示这一项。" : "Shown when a route has no contact of its own."}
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
              <Button type="submit" disabled={savingProfile} variant="outline" className="rounded-xl">
                {savingProfile ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
                {isZh ? "保存名片" : "Save profile"}
              </Button>
            </form>
          </section>

          <section aria-labelledby="history-heading" className="rounded-3xl bg-white border border-purple-100 p-5 sm:p-6">
            <h2 id="history-heading" className="text-lg font-bold text-gray-900">
              {isZh ? "额度记录" : "Credit history"}
            </h2>
            {creditTransactions.length === 0 ? (
              <p className="text-sm text-gray-500 mt-3">{isZh ? "还没有记录" : "No activity yet"}</p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-100 max-h-96 overflow-y-auto">
                {creditTransactions.map((tx) => (
                  <li key={tx.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">
                        {txLabels[tx.txType] || tx.note || tx.txType} · {getPassLabel(tx.passType, isZh)}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {new Date(tx.createdAt).toLocaleString(isZh ? "zh-CN" : "en-US")}
                      </p>
                    </div>
                    <span className={cn("font-bold flex-shrink-0", tx.delta > 0 ? "text-emerald-700" : "text-gray-700")}>
                      {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Dialog open={Boolean(activeRoute)} onOpenChange={(open) => !open && setActiveRoute(null)}>
        <DialogContent className="sm:max-w-xl rounded-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold pr-6 break-words">{activeRoute?.name}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleMint} className="space-y-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={isZh ? "解锁码类型" : "Code type"}>
              {PASS_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={passType === type}
                  onClick={() => setPassType(type)}
                  className={cn(
                    "rounded-2xl border-2 p-3 text-left transition-colors",
                    passType === type ? "border-purple-500 bg-purple-50/50" : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <span className="block text-sm font-bold text-gray-900">{getPassLabel(type, isZh)}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">
                    {isZh
                      ? `剩余 ${type === "1day" ? credits.dayCredits : credits.permCredits} 点`
                      : `${type === "1day" ? credits.dayCredits : credits.permCredits} credits left`}
                  </span>
                </button>
              ))}
            </div>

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

            {activeRoute && !activeRoute.isCodeGated && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {isZh
                  ? "生成后，这条路线会改为「凭码解锁」，并展示在精选路线，未解锁的人只能看到简介和评价。"
                  : "This route will become code-gated and listed in Routes. Visitors without a code only see its summary and reviews."}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className={cn("text-sm", isShort || !isCountValid ? "text-red-600" : "text-gray-600")} role="status">
                {!isCountValid
                  ? isZh
                    ? `数量需为 1 到 ${MAX_CODES_PER_BATCH}`
                    : `Enter 1 to ${MAX_CODES_PER_BATCH}`
                  : isShort
                  ? isZh
                    ? `额度不足，还差 ${parsedCount - balance} 点`
                    : `${parsedCount - balance} more credits needed`
                  : isZh
                  ? `将扣除 ${parsedCount} 点，剩余 ${balance - parsedCount} 点`
                  : `Uses ${parsedCount} credits, ${balance - parsedCount} left`}
              </p>
              <Button
                type="submit"
                disabled={minting || !isCountValid || isShort}
                className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold"
              >
                {minting ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Plus className="w-4 h-4 mr-1.5" />}
                {isZh ? "生成解锁码" : "Generate codes"}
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
                <Loader2 className="w-6 h-6 text-purple-600 animate-spin" />
              </div>
            ) : codes.length === 0 ? (
              <p className="text-center py-6 text-sm text-gray-500">
                {isZh ? "还没有生成过解锁码" : "No codes generated yet"}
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
                      <span className="text-xs text-gray-500 flex-shrink-0">{isZh ? "已使用" : "Used"}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCopy(c.code, c.code)}
                        aria-label={isZh ? `复制 ${c.code}` : `Copy ${c.code}`}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-purple-700 hover:bg-purple-50 flex-shrink-0"
                      >
                        {copied === c.code ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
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
