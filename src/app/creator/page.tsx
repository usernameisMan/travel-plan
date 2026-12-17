"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http, HttpError } from "@/lib/http";
import { getCreatorHref } from "@/lib/creators";
import { getAccessLabel, getCodeTypeName, getPassDescription, getShareMode, type PassType } from "@/lib/access";
import { getRedeemEntryHref } from "@/lib/redeem";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import { markCodesHandedOut } from "@/lib/handedOutCodes";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { SignInGate } from "@/components/SignInGate";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import GrantAccessPanel, { type GenerateCodesPreset } from "@/components/GrantAccessPanel";
import { PageGuide } from "@/components/PageGuide";
import { PassTypePicker } from "@/components/PassTypePicker";
import { ShareManagerDialog, type ShareManagerPacket, type ShareManagerUpdate } from "@/components/ShareManagerDialog";
import {
  AlertCircle,
  BookOpen,
  Check,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  MapPin,
  Plus,
  RotateCw,
  Save,
  Share2,
} from "lucide-react";

interface StudioRoute {
  id: number;
  name: string;
  description?: string;
  shareType?: string;
  /** The route's own contact; empty means the profile contact is shown */
  creatorContact?: string;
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

/** One of the user's own plans as /api/packets returns it: what the share dialog and the row map need */
interface OwnPacket extends ShareManagerPacket {
  previewCoords?: Array<[number, number]>;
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

const getPassDescriptionForSubscription = (isZh: boolean) => getPassDescription("creator_month", isZh, "creator");

const MAX_CODES_PER_BATCH = 200;
const ROUTE_PASS_TYPES: PassType[] = ["1day", "permanent"];
/** Small default batch: a permanent card costs 6 credits each, so 10 would quietly spend 60 */
const DEFAULT_BATCH = 3;
/** Spends this large ask for a second click */
const BIG_SPEND = 20;

// Names the editor gives a route nobody named, and names of saved copies; a listing should not go out with them
const PLACEHOLDER_NAMES = new Set(["", "未命名路线", "未命名计划", "我的旅行计划", "untitled route", "untitled plan", "my travel plan"]);
const isPlaceholderName = (name?: string) => {
  const clean = (name || "").trim();
  return PLACEHOLDER_NAMES.has(clean.toLowerCase()) || /(\(copy\)|（副本）|副本)$/i.test(clean);
};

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
  const { isAuthenticated, isLoading, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loadError, setLoadError] = useState<LoadErrorKind | null>(null);
  const [profile, setProfile] = useState({ displayName: "", bio: "", contactInfo: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfile, setSavedProfile] = useState({ displayName: "", bio: "", contactInfo: "" });

  const [target, setTarget] = useState<CodeTarget | null>(null);
  const [codes, setCodes] = useState<UnlockCode[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  /** A failed load is not "no codes yet": it gets its own message and a retry */
  const [codesFailed, setCodesFailed] = useState(false);
  const [routePassType, setRoutePassType] = useState<PassType>("1day");
  const [count, setCount] = useState(String(DEFAULT_BATCH));
  const [gateAcknowledged, setGateAcknowledged] = useState(false);
  const [confirmSpend, setConfirmSpend] = useState(false);
  const [note, setNote] = useState("");
  const [minting, setMinting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  /** Bumped after codes are generated, so the grant panel reloads what is left */
  const [codesVersion, setCodesVersion] = useState(0);
  /** The user's plans by id, for the share dialog and the route maps; empty until loaded */
  const [ownPackets, setOwnPackets] = useState<Record<string, OwnPacket>>({});
  const [sharingId, setSharingId] = useState<number | null>(null);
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
      setLoadError(null);
      return res.data;
    } catch (err) {
      console.error("Failed to load access codes page:", err);
      setLoadError(getLoadErrorKind(err));
      return null;
    }
  }, [ensureToken]);

  const fetchOwnPackets = useCallback(async () => {
    try {
      await ensureToken();
      const res = await http.get<{ data?: OwnPacket[] }>("/api/packets");
      setOwnPackets(Object.fromEntries((res.data || []).map((p) => [String(p.id), p])));
    } catch (err) {
      // Rows still work without maps; the share dialog falls back to what the dashboard knows
      console.warn("Failed to load own plans for the code page:", err);
    }
  }, [ensureToken]);

  const loadCodes = useCallback(
    async (codeTarget: CodeTarget) => {
      setCodesLoading(true);
      setCodesFailed(false);
      try {
        await ensureToken();
        const res = await http.get<{ data: UnlockCode[] }>(getCodesPath(codeTarget));
        setCodes(res.data || []);
      } catch (err) {
        console.error("Failed to load codes:", err);
        setCodes([]);
        setCodesFailed(true);
      } finally {
        setCodesLoading(false);
      }
    },
    [ensureToken]
  );

  /** Defaults to as many codes as the balance pays for, at most DEFAULT_BATCH and never below 1 */
  const affordableCount = useCallback(
    (type: PassType, data: Dashboard | null = dashboard) => {
      const unit = data?.codeCosts[type] || 1;
      return String(Math.max(1, Math.min(DEFAULT_BATCH, Math.floor((data?.balance ?? 0) / unit))));
    },
    [dashboard]
  );

  const openCodes = useCallback(
    (codeTarget: CodeTarget, preset?: GenerateCodesPreset, data?: Dashboard | null) => {
      const type = codeTarget === "subscription" ? "creator_month" : preset?.passType ?? "1day";
      if (codeTarget !== "subscription") setRoutePassType(type);
      setTarget(codeTarget);
      setCodes([]);
      setNote(preset?.forGrant ? (isZh ? "授权专用" : "For a grant") : "");
      setCount(preset?.forGrant ? "1" : affordableCount(type, data));
      loadCodes(codeTarget);
    },
    [loadCodes, affordableCount, isZh]
  );

  useEffect(() => {
    if (isLoading || !isAuthenticated || handledQueryRef.current) return;
    handledQueryRef.current = true;

    const routeId = Number(new URLSearchParams(window.location.search).get("guide"));
    fetchOwnPackets();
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
      if (route) openCodes(route, undefined, data);
    });
  }, [isLoading, isAuthenticated, fetchDashboard, fetchOwnPackets, openCodes]);

  const activeRoute = target === "subscription" ? null : target;
  const passType = target === "subscription" ? "creator_month" : routePassType;
  const dialogTitle = activeRoute
    ? isZh
      ? `为「${activeRoute.name}」生成分享码`
      : `Generate codes for “${activeRoute.name}”`
    : isZh
    ? "生成阅读订阅码"
    : "Generate subscription codes";
  const balance = dashboard?.balance ?? 0;
  const parsedCount = Number(count);
  const isCountValid =
    Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= MAX_CODES_PER_BATCH;
  const cost = dashboard && isCountValid ? parsedCount * dashboard.codeCosts[passType] : 0;
  const isShort = isCountValid && cost > balance;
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

  const handleRoutePassTypeChange = (type: PassType) => {
    setRoutePassType(type);
    // Keep a count the user typed unless the new type makes it unaffordable
    const unit = dashboard?.codeCosts[type] || 1;
    if (!isCountValid || parsedCount * unit > balance) setCount(affordableCount(type));
  };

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

  const handleCopy = async (text: string, key: string, handedOut: string[]) => {
    try {
      await navigator.clipboard.writeText(text);
      markCodesHandedOut(handedOut);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast.error(isZh ? "复制失败" : "Copy failed");
    }
  };

  const unusedCodes = codes.filter((c) => !c.usedBy);
  const fileBase = `planpingo-${activeRoute?.id ?? "subscription"}-codes`;
  // Opens the redeem dialog with the code filled in; works signed out too
  const redeemLink = (code: string) =>
    typeof window === "undefined" ? getRedeemEntryHref(code) : `${window.location.origin}${getRedeemEntryHref(code)}`;

  const handleExportTxt = () => {
    markCodesHandedOut(unusedCodes.map((c) => c.code));
    downloadFile(`${fileBase}.txt`, unusedCodes.map((c) => c.code).join("\n"), "text/plain");
  };

  const handleExportCsv = () => {
    const header = isZh
      ? ["分享码", "兑换链接", "路线", "类型", "备注", "状态", "生成时间", "兑换时间"]
      : ["Code", "Redeem link", "Route", "Type", "Note", "Status", "Created", "Redeemed"];
    const rows = codes.map((c) => [
      c.code,
      c.usedBy ? "" : redeemLink(c.code),
      activeRoute?.name || (isZh ? "全部公开路线" : "All public routes"),
      getCodeTypeName(c.passType, isZh),
      c.note || "",
      c.usedBy ? (isZh ? "已使用" : "Used") : isZh ? "未使用" : "Unused",
      c.createdAt,
      c.usedAt || "",
    ]);
    const csv = [header, ...rows].map((row) => row.map(toCsvCell).join(",")).join("\r\n");
    markCodesHandedOut(unusedCodes.map((c) => c.code));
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
      <SignInGate
        title={isZh ? "登录后管理分享码" : "Sign in to manage access codes"}
        text={isZh ? "生成和导出分享码、授权读者，都在这里。" : "Generate and export access codes and grant readers access here."}
      />
    );
  }

  if (!dashboard) {
    if (loadError) {
      return <LoadError kind={loadError === "notFound" ? "failed" : loadError} onRetry={() => fetchDashboard()} />;
    }
    return (
      <div role="status" aria-label={isZh ? "加载中" : "Loading"} className="w-full h-full flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-brand-600 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  const { codeCosts, creatorId, guides, subscription, summary } = dashboard;
  const canSellSubscription = guides.some((route) => route.isCodeGated && route.isPublic);
  const totalViews = guides.reduce((sum, route) => sum + (route.views || 0), 0);
  const hasPublicRoute = guides.some((route) => route.isPublic);

  // The share dialog needs the full plan; until /api/packets answers, the dashboard fields stand in
  const sharePacket = (route: StudioRoute): ShareManagerPacket => {
    const own = ownPackets[String(route.id)];
    return {
      shareType: route.shareType,
      description: route.description,
      creatorContact: route.creatorContact,
      ...own,
      id: route.id,
      name: own?.name || route.name,
      isPublic: route.isPublic,
    };
  };
  const sharingRoute = guides.find((g) => g.id === sharingId) || null;

  const openShare = (route: StudioRoute) => {
    // One dialog at a time: the code dialog closes so the share dialog is not stacked on it
    setTarget(null);
    setSharingId(route.id);
  };

  const handleShareSaved = (routeId: number, update: ShareManagerUpdate) => {
    setOwnPackets((prev) => {
      const key = String(routeId);
      return prev[key] ? { ...prev, [key]: { ...prev[key], ...update } } : prev;
    });
    fetchDashboard();
  };

  // Things readers see on a listed route, checked before codes make the route public. Hints only:
  // nothing here blocks generating codes or saves anything.
  const listingChecks = activeRoute
    ? (() => {
        const own = ownPackets[String(activeRoute.id)];
        const description = (own?.description ?? activeRoute.description ?? "").trim();
        const contact = (activeRoute.creatorContact || savedProfile.contactInfo).trim();
        return [
          {
            key: "name",
            ok: !isPlaceholderName(activeRoute.name),
            okText: isZh ? `名称：${activeRoute.name}` : `Name: ${activeRoute.name}`,
            missingText: isZh ? "名称还是默认的，读者在精选路线里分不出它" : "The name is still a default one",
            action: (
              <Link href={`/createTravelPlan?packetId=${activeRoute.id}`} className="font-semibold text-brand-700 hover:underline">
                {isZh ? "去编辑器改名" : "Rename in the editor"}
              </Link>
            ),
          },
          {
            key: "description",
            ok: Boolean(description),
            okText: isZh ? "已写简介" : "Summary written",
            missingText: isZh ? "还没有简介：没码的读者只能靠它决定买不买" : "No summary yet: it is all readers see before buying",
            action: (
              <button type="button" onClick={() => openShare(activeRoute)} className="font-semibold text-brand-700 hover:underline">
                {isZh ? "在分享方式里填写" : "Add in sharing"}
              </button>
            ),
          },
          {
            key: "cover",
            ok: Boolean(own?.coverImgUrl?.trim()),
            // Optional: the card falls back to a blurred city backdrop
            optional: true,
            okText: isZh ? "已设封面图" : "Cover image set",
            missingText: isZh ? "没有封面图，卡片会用模糊的城市底图（选填）" : "No cover image; the card uses a blurred city map (optional)",
            action: (
              <button type="button" onClick={() => openShare(activeRoute)} className="font-semibold text-brand-700 hover:underline">
                {isZh ? "添加封面" : "Add a cover"}
              </button>
            ),
          },
          {
            key: "contact",
            ok: Boolean(contact),
            okText: isZh ? `联系方式：${contact}` : `Contact: ${contact}`,
            missingText: isZh ? "没有联系方式，读者找不到你买码" : "No contact, so readers cannot reach you for a code",
            action: (
              <a href="#profile-heading" onClick={() => setTarget(null)} className="font-semibold text-brand-700 hover:underline">
                {isZh ? "填写名片联系方式" : "Add one to your profile"}
              </a>
            ),
          },
        ];
      })()
    : [];

  const sectionLinks = [
    { href: "#routes-heading", label: isZh ? "路线和分享码" : "Routes and codes" },
    { href: "#grants-heading", label: isZh ? "授权用户" : "Grant access" },
    { href: "#subscription-heading", label: isZh ? "阅读订阅" : "Subscriptions" },
    { href: "#profile-heading", label: isZh ? "创作者名片" : "Profile" },
  ];

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <header className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">{isZh ? "分享码管理" : "Access codes"}</h1>
            <Link
              href="/packets"
              className="tap-area text-sm font-semibold text-brand-700 hover:underline underline-offset-2"
            >
              {isZh ? "在「我的路线」里编辑路线" : "Edit routes in My routes"}
            </Link>
          </div>
          <p className="text-sm text-gray-600 tabular-nums">
            <span className="font-semibold text-gray-900">
              {isZh ? `剩余 ${balance} 积分` : `${balance} ${balance === 1 ? "credit" : "credits"} left`}
            </span>{" "}
            <Link href="/credits" className="tap-area font-semibold text-brand-700 hover:underline underline-offset-2">
              {isZh ? "购买积分" : "Buy credits"}
            </Link>
            <span className="text-gray-400" aria-hidden="true">
              {" · "}
            </span>
            {isZh
              ? `${summary.codeGatedGuides} 条凭码路线 · ${totalViews} 次浏览 · ${summary.totalRedeemed} 人已兑换 · ${summary.totalUnusedCodes} 个码未使用`
              : `${summary.codeGatedGuides} code-gated routes · ${totalViews} views · ${summary.totalRedeemed} redeemed · ${summary.totalUnusedCodes} unused codes`}
          </p>
          <nav aria-label={isZh ? "本页内容" : "On this page"}>
            <ul className="flex flex-wrap gap-1.5">
              {sectionLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="inline-flex h-11 sm:h-9 items-center rounded-full border border-brand-100 bg-white px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        {/* Readers buy codes through the contact; without one they have no way to reach you */}
        {guides.some((g) => g.isCodeGated && g.isPublic) && !savedProfile.contactInfo.trim() && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {isZh
              ? "你还没填联系方式，读者看到凭码路线后找不到你买码。"
              : "You have no contact yet, so readers of your code-gated routes cannot reach you for a code."}{" "}
            <a href="#profile-heading" className="tap-area font-semibold underline underline-offset-2">
              {isZh ? "去填写" : "Add one"}
            </a>
          </p>
        )}

        <section
          aria-labelledby="routes-heading"
          className="rounded-3xl bg-white border border-brand-100 shadow-sm p-5 sm:p-6 scroll-mt-20"
        >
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
              {guides.map((route) => {
                const own = ownPackets[String(route.id)];
                const mode = getShareMode(own ?? { ...route, shareType: route.isCodeGated ? "code_gated" : route.shareType });
                const thumb = own?.coverImgUrl?.trim() || getStaticMapCoverUrl(own?.previewCoords, { padding: 24 });
                return (
                  <li key={route.id} className="py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-20 h-14 sm:w-24 sm:h-16 rounded-xl overflow-hidden bg-brand-50 border border-brand-100 flex-shrink-0 flex items-center justify-center">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb} alt="" loading="lazy" className="w-full h-full object-cover" />
                        ) : (
                          <MapPin className="w-5 h-5 text-brand-300" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-gray-900 truncate">{route.name}</span>
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0",
                              mode === "private" ? "bg-gray-100 text-gray-600" : "bg-brand-50 text-brand-700"
                            )}
                          >
                            {getAccessLabel(mode, isZh)}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          {isZh
                            ? `${route.views} 次浏览 · ${route.redeemedCount} 人兑换 · 未使用：1 日码 ${route.unusedDayCodes}，永久卡 ${route.unusedPermCodes}`
                            : `${route.views} views · ${route.redeemedCount} redeemed · Unused: ${route.unusedDayCodes} 1-day, ${route.unusedPermCodes} permanent`}
                          {route.reviewCount > 0 && ` · ★ ${route.avgRating} (${route.reviewCount})`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button
                        variant="outline"
                        onClick={() => openShare(route)}
                        className="h-11 sm:h-10 rounded-xl"
                      >
                        <Share2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        {isZh ? "分享方式" : "Sharing"}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => openCodes(route)}
                        className="h-11 sm:h-10 rounded-xl border-brand-200 text-brand-700 hover:bg-brand-50"
                      >
                        <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
                        {isZh ? "管理分享码" : "Manage codes"}
                      </Button>
                      {route.isPublic && (
                        <Link
                          href={`/travelPlans/${route.id}`}
                          aria-label={isZh ? `打开「${route.name}」的路线页面` : `Open the page of “${route.name}”`}
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-500 hover:text-brand-700 hover:bg-brand-50"
                        >
                          <ExternalLink className="w-4 h-4" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <PageGuide page="creator" />

        <GrantAccessPanel
          routes={guides.map((route) => ({ id: route.id, name: route.name }))}
          isZh={isZh}
          ensureToken={ensureToken}
          codesVersion={codesVersion}
          onGranted={() => fetchDashboard()}
          onGenerateCodes={(grantTarget, preset) => {
            if (grantTarget === "subscription") {
              openCodes("subscription", preset);
              return;
            }
            const route = guides.find((g) => g.id === grantTarget.id);
            if (route) openCodes(route, preset);
          }}
        />

        <section
          aria-labelledby="subscription-heading"
          className="rounded-2xl border border-gray-200 px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 scroll-mt-20"
        >
          <div className="min-w-0">
            <h2 id="subscription-heading" className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-brand-600" aria-hidden="true" />
              {isZh ? "阅读订阅" : "Subscriptions"}
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              {getPassDescriptionForSubscription(isZh)}
              {" · "}
              {isZh
                ? `${subscription.activeSubscribers} 人订阅中 · ${subscription.usedCodes} 个码已兑换 · ${subscription.unusedCodes} 个未使用`
                : `${subscription.activeSubscribers} active · ${subscription.usedCodes} redeemed · ${subscription.unusedCodes} unused`}
            </p>
            {!canSellSubscription && (
              <p className="text-xs text-amber-800 mt-1">
                {isZh
                  ? "需要先有一条公开的「凭码解锁」路线，才能生成阅读订阅码。"
                  : "Publish a code-gated route first to create subscription codes."}
              </p>
            )}
          </div>
          <Button
            variant="outline"
            onClick={() => openCodes("subscription")}
            disabled={!canSellSubscription && subscription.unusedCodes + subscription.usedCodes === 0}
            className="h-11 sm:h-10 rounded-xl border-brand-200 text-brand-700 hover:bg-brand-50 flex-shrink-0"
          >
            <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
            {isZh ? "管理阅读订阅码" : "Manage subscription codes"}
          </Button>
        </section>

        <section
          aria-labelledby="profile-heading"
          className="rounded-3xl bg-white border border-brand-100 shadow-sm p-5 sm:p-6 scroll-mt-20"
        >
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
                  ? "显示在你的每条路线上，点开是你的主页。不填则显示为「旅行创作者」。在「分享方式」里改昵称，也会改到这里。"
                  : "Shown on each of your routes and links to your page. Left empty, it reads “Travel creator”. Changing it in Sharing changes it here too."}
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
                  ? "读者通过它联系你购买分享码。每条路线也可以在「分享方式」里单独填写；留空的路线都用这一项。"
                  : "Readers use it to ask you for codes. A route can have its own contact in Sharing; routes left empty use this one."}
              </p>
              {guides.some((g) => g.creatorContact?.trim()) && (
                <p className="text-xs text-gray-500">
                  {isZh ? "单独填了联系方式的路线：" : "Routes with their own contact: "}
                  {guides
                    .filter((g) => g.creatorContact?.trim())
                    .map((g, i) => (
                      <React.Fragment key={g.id}>
                        {i > 0 && (isZh ? "、" : ", ")}
                        <button
                          type="button"
                          onClick={() => openShare(g)}
                          className="tap-area font-semibold text-brand-700 hover:underline"
                        >
                          {g.name}
                        </button>
                      </React.Fragment>
                    ))}
                </p>
              )}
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
                className={cn("h-11 rounded-xl", profileDirty && "bg-brand-600 hover:bg-brand-700 text-white")}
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

      <ShareManagerDialog
        packet={sharingRoute ? sharePacket(sharingRoute) : null}
        open={sharingRoute !== null}
        onOpenChange={(open) => !open && setSharingId(null)}
        onSaved={(update) => sharingRoute && handleShareSaved(sharingRoute.id, update)}
      />

      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="sm:max-w-xl rounded-3xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold pr-6 break-words">{dialogTitle}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleMint} className="space-y-4">
            {!activeRoute && (
              <p className="text-sm text-gray-600 leading-relaxed">
                {isZh
                  ? `每个码 ${codeCosts.creator_month} 积分。${getPassDescriptionForSubscription(true)}；再兑换一个会在剩余时间上顺延 30 天。`
                  : `${codeCosts.creator_month} credits per code. ${getPassDescriptionForSubscription(false)}. Another code adds 30 days.`}
              </p>
            )}
            {activeRoute && (
              <PassTypePicker
                types={ROUTE_PASS_TYPES}
                value={routePassType}
                onChange={handleRoutePassTypeChange}
                isZh={isZh}
                label={isZh ? "分享码类型" : "Code type"}
                costs={codeCosts}
              />
            )}

            <div className="grid grid-cols-[110px_1fr] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="mint-count">{isZh ? "数量" : "Quantity"}</Label>
                <Input
                  id="mint-count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_CODES_PER_BATCH}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  aria-describedby="mint-cost"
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
              <div className="rounded-xl border border-gray-200 px-3 py-3 space-y-2">
                <p className="text-sm font-semibold text-gray-900">{isZh ? "上架前检查" : "Before it is listed"}</p>
                <p className="text-xs text-gray-600">
                  {isZh
                    ? "生成后这条路线会出现在精选路线里，没码的读者只能看到下面这些。"
                    : "After this the route is listed in Routes, and readers without a code see only the items below."}
                </p>
                <ul className="space-y-1.5">
                  {listingChecks.map((item) => (
                    <li key={item.key} className="flex items-start gap-2 text-xs leading-relaxed">
                      {item.ok ? (
                        <CircleCheck className="w-4 h-4 mt-px flex-shrink-0 text-brand-600" aria-hidden="true" />
                      ) : (
                        <AlertCircle
                          className={cn("w-4 h-4 mt-px flex-shrink-0", item.optional ? "text-gray-400" : "text-amber-600")}
                          aria-hidden="true"
                        />
                      )}
                      <span className={cn("min-w-0 break-words", item.ok ? "text-gray-700" : item.optional ? "text-gray-600" : "text-amber-900")}>
                        <span className="sr-only">{item.ok ? (isZh ? "已完成：" : "Done: ") : isZh ? "待补：" : "To do: "}</span>
                        {item.ok ? item.okText : item.missingText}
                        {!item.ok && <> · {item.action}</>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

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
              <p
                id="mint-cost"
                className={cn("text-sm", !isCountValid ? "text-red-600" : isShort ? "text-amber-800" : "text-gray-600")}
                role="status"
              >
                {!isCountValid
                  ? isZh
                    ? `数量需为 1 到 ${MAX_CODES_PER_BATCH}`
                    : `Enter 1 to ${MAX_CODES_PER_BATCH}`
                  : isShort
                  ? isZh
                    ? `需要 ${cost} 积分，你有 ${balance}，还差 ${cost - balance}。`
                    : `Needs ${cost} credits; you have ${balance}, ${cost - balance} short. `
                  : isZh
                  ? `将扣除 ${cost} 积分，剩余 ${balance - cost}`
                  : `Uses ${cost} credits, ${balance - cost} left`}
                {isShort && (
                  <Link href="/credits" className="tap-area font-semibold text-brand-700 hover:underline">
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
                className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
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
                  onClick={() =>
                    handleCopy(
                      unusedCodes.map((c) => c.code).join("\n"),
                      "all",
                      unusedCodes.map((c) => c.code)
                    )
                  }
                  className="tap-area rounded-xl"
                >
                  {copied === "all" ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
                  {isZh ? "复制未使用" : "Copy unused"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unusedCodes.length === 0}
                  onClick={() =>
                    handleCopy(
                      unusedCodes.map((c) => redeemLink(c.code)).join("\n"),
                      "all-links",
                      unusedCodes.map((c) => c.code)
                    )
                  }
                  title={isZh ? "每个码一条兑换链接，读者点开即可兑换" : "One redeem link per code; readers open it to redeem"}
                  className="tap-area rounded-xl"
                >
                  {copied === "all-links" ? <Check className="w-4 h-4 mr-1.5" /> : <Link2 className="w-4 h-4 mr-1.5" />}
                  {isZh ? "复制兑换链接" : "Copy redeem links"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unusedCodes.length === 0}
                  onClick={handleExportTxt}
                  title={isZh ? "仅未使用的码，每行一个" : "Unused codes only, one per line"}
                  className="tap-area rounded-xl"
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
                  title={isZh ? "全部码及状态，含兑换链接" : "All codes with status and redeem links"}
                  className="tap-area rounded-xl"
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
            ) : codesFailed ? (
              <div role="alert" className="text-center py-6 space-y-2">
                <p className="text-sm text-gray-600">{isZh ? "分享码没加载出来。" : "Could not load the codes."}</p>
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => target && loadCodes(target)}>
                  <RotateCw className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isZh ? "重试" : "Try again"}
                </Button>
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
                        {getCodeTypeName(c.passType, isZh)}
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
                      <div className="flex items-center flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(c.code, c.code, [c.code])}
                          aria-label={isZh ? `复制 ${c.code}` : `Copy ${c.code}`}
                          title={isZh ? "复制分享码" : "Copy code"}
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-brand-700 hover:bg-brand-50"
                        >
                          {copied === c.code ? <Check className="w-4 h-4 text-brand-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(redeemLink(c.code), `link-${c.code}`, [c.code])}
                          aria-label={isZh ? `复制 ${c.code} 的兑换链接` : `Copy redeem link for ${c.code}`}
                          title={isZh ? "复制兑换链接" : "Copy redeem link"}
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-brand-700 hover:bg-brand-50"
                        >
                          {copied === `link-${c.code}` ? (
                            <Check className="w-4 h-4 text-brand-600" />
                          ) : (
                            <Link2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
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
