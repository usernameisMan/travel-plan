"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { http, HttpError } from "@/lib/http";
import { getCreatorHref } from "@/lib/creators";
import { getCodeTypeName, getPassDescription, getShareMode, MINTABLE_PASS_TYPES, type PassType } from "@/lib/access";
import { getRedeemEntryHref } from "@/lib/redeem";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import { markCodesHandedOut } from "@/lib/handedOutCodes";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { SignInGate } from "@/components/SignInGate";
import { LoadError, getLoadErrorKind, type LoadErrorKind } from "@/components/LoadError";
import { toast } from "@/components/ui/toaster";
import { CodeTag, JournalButton, journalButtonClass } from "@/components/journal";
import { ShareModeBadge } from "@/components/ShareModeBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import GrantAccessPanel, { type GenerateCodesPreset } from "@/components/GrantAccessPanel";
import { PageGuide } from "@/components/PageGuide";
import { CreatorProtectionNote } from "@/components/CreatorProtectionNote";
import { RouteQr } from "@/components/RouteQr";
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
  QrCode,
  RotateCw,
  Save,
  Share2,
} from "lucide-react";

const TEXT_LINK = "tap-area font-semibold text-mint-deep underline decoration-mint-deep/40 underline-offset-2 hover:decoration-mint-deep";
const ICON_BUTTON = "h-11 w-11 flex-shrink-0 flex items-center justify-center rounded-control transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";
const FIELD_LABEL = "block text-sm font-bold text-ink";
const FIELD_HINT = "text-xs text-ink-muted leading-relaxed";
const DIALOG_PAPER = "j-paper border-0 bg-paper rounded-sheet shadow-sheet";

/** A number written in Fredoka inside running text: credits, views, codes left */
function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("font-round font-semibold tabular-nums text-ink", className)}>{children}</span>;
}

/** "n label · n label": the numbers in Fredoka, the words as they were */
function Stats({ items, className }: { items: Array<[number, string]>; className?: string }) {
  return (
    <span className={className}>
      {items.map(([n, label], i) => (
        <React.Fragment key={i}>
          {i > 0 && " · "}
          <Num>{n}</Num>
          {label}
        </React.Fragment>
      ))}
    </span>
  );
}

interface StudioRoute {
  id: number;
  name: string;
  description?: string;
  shareType?: string;
  /** Last time it went out as free or code-gated (2-hour cooldown on access changes) */
  shareModeChangedAt?: string | null;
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
  /** The types that can still be created; a backend from before the 7-day pass does not send it */
  mintablePassTypes?: PassType[];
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
/** Only the 7-day pass can still be created; codes of retired types made before still show and work */
const ROUTE_PASS_TYPES: PassType[] = MINTABLE_PASS_TYPES;
/** Small default batch, so a first try does not quietly spend 10 credits */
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
  const { isAuthenticated, isLoading, getToken } = useAuth();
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
  const [routePassType, setRoutePassType] = useState<PassType>("7day");
  const [count, setCount] = useState(String(DEFAULT_BATCH));
  const [gateAcknowledged, setGateAcknowledged] = useState(false);
  const [confirmSpend, setConfirmSpend] = useState(false);
  const [note, setNote] = useState("");
  const [minting, setMinting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  /** The code whose QR code is open */
  const [qrCode, setQrCode] = useState<string | null>(null);
  /** Bumped after codes are generated, so the grant panel reloads what is left */
  const [codesVersion, setCodesVersion] = useState(0);
  /** The user's plans by id, for the share dialog and the route maps; empty until loaded */
  const [ownPackets, setOwnPackets] = useState<Record<string, OwnPacket>>({});
  const [sharingId, setSharingId] = useState<number | null>(null);
  const handledQueryRef = useRef(false);

  const ensureToken = useCallback(async () => {
    if (useAuthStore.getState().token) return;
    useAuthStore.getState().setToken(await getToken());
  }, [getToken]);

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
      const type = codeTarget === "subscription" ? "creator_month" : preset?.passType ?? "7day";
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
      ? `为「${activeRoute.name}」开通 7 天私密访问权限`
      : `Open 7-day private passes for “${activeRoute.name}”`
    : isZh
    ? "阅读订阅码"
    : "Subscription codes";
  const balance = dashboard?.balance ?? 0;
  const parsedCount = Number(count);
  const isCountValid =
    Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= MAX_CODES_PER_BATCH;
  // A backend from before the 7-day pass sends no cost for it; it replaced the 1-credit 1-day code
  const cost = dashboard && isCountValid ? parsedCount * (dashboard.codeCosts[passType] ?? 1) : 0;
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
        // A backend from before the 7-day pass would read "7day" as a 6-credit permanent card;
        // "1day" is the 1-credit code the 7-day pass replaced, and the new backend maps it to "7day"
        passType: passType === "7day" && !dashboard?.mintablePassTypes ? "1day" : passType,
        count: parsedCount,
        note: note.trim(),
      });
      toast.success(isZh ? `已开通 ${res.data.length} 个 7 天私密访问权限` : `Opened ${res.data.length} 7-day passes`);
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
  // What "copy code" puts on the clipboard: the code plus the link that opens it pre-filled
  const inviteText = (code: string) =>
    isZh ? `分享码：${code}\n打开链接激活：${redeemLink(code)}` : `Code: ${code}\nOpen to activate: ${redeemLink(code)}`;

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
      <div role="status" aria-label={isZh ? "加载中" : "Loading"} className="j-mat w-full h-full min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-mint-deep animate-spin" aria-hidden="true" />
      </div>
    );
  }

  const { codeCosts, creatorId, guides, subscription, summary } = dashboard;
  // Subscription codes are retired: the section stays only for creators who already made some
  const hasSubscriptionCodes = subscription.unusedCodes + subscription.usedCodes > 0;
  const totalViews = guides.reduce((sum, route) => sum + (route.views || 0), 0);
  const hasPublicRoute = guides.some((route) => route.isPublic);

  // The share dialog needs the full plan; until /api/packets answers, the dashboard fields stand in
  const sharePacket = (route: StudioRoute): ShareManagerPacket => {
    const own = ownPackets[String(route.id)];
    return {
      shareType: route.shareType,
      shareModeChangedAt: route.shareModeChangedAt,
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
              <Link href={`/createTravelPlan?packetId=${activeRoute.id}`} className={TEXT_LINK}>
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
              <button type="button" onClick={() => openShare(activeRoute)} className={TEXT_LINK}>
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
              <button type="button" onClick={() => openShare(activeRoute)} className={TEXT_LINK}>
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
              <a href="#profile-heading" onClick={() => setTarget(null)} className={TEXT_LINK}>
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
    ...(hasSubscriptionCodes ? [{ href: "#subscription-heading", label: isZh ? "阅读订阅" : "Subscriptions" }] : []),
    { href: "#profile-heading", label: isZh ? "创作者名片" : "Profile" },
  ];

  return (
    <div className="j-mat w-full min-h-screen pb-16">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <header className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <h1 className="font-display text-3xl sm:text-4xl leading-tight text-ink">{isZh ? "分享码管理" : "Access codes"}</h1>
            <Link href="/packets" className={cn(TEXT_LINK, "text-sm")}>
              {isZh ? "在「我的路线」里编辑路线" : "Edit routes in My routes"}
            </Link>
          </div>
          <p className="text-sm text-ink-soft">
            <span className="font-bold text-ink">
              {isZh ? "剩余 " : ""}
              <Num className="text-xl">{balance}</Num>
              {isZh ? " 积分" : ` ${balance === 1 ? "credit" : "credits"} left`}
            </span>{" "}
            <Link href="/credits" className={TEXT_LINK}>
              {isZh ? "购买积分" : "Buy credits"}
            </Link>
            <span className="text-ink-muted" aria-hidden="true">
              {" · "}
            </span>
            <Stats
              items={
                isZh
                  ? [
                      [summary.codeGatedGuides, " 条凭码路线"],
                      [totalViews, " 次浏览"],
                      [summary.totalRedeemed, " 人已兑换"],
                      [summary.totalUnusedCodes, " 个码未使用"],
                    ]
                  : [
                      [summary.codeGatedGuides, " code-gated routes"],
                      [totalViews, " views"],
                      [summary.totalRedeemed, " redeemed"],
                      [summary.totalUnusedCodes, " unused codes"],
                    ]
              }
            />
          </p>
          <nav aria-label={isZh ? "本页内容" : "On this page"}>
            <ul className="flex flex-wrap gap-1.5">
              {sectionLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="j-chip min-h-[44px] sm:min-h-[36px] text-xs">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        {/* Why a code-gated route beats selling a file (#192) */}
        <CreatorProtectionNote language={language} />

        {/* Readers buy codes through the contact; without one they have no way to reach you */}
        {guides.some((g) => g.isCodeGated && g.isPublic) && !savedProfile.contactInfo.trim() && (
          <p className="rounded-card border-[1.5px] border-butter-deep bg-butter/25 px-4 py-3 text-sm text-ink shadow-card">
            {isZh
              ? "你还没填联系方式，读者看到凭码路线后找不到你买码。"
              : "You have no contact yet, so readers of your code-gated routes cannot reach you for a code."}{" "}
            <a href="#profile-heading" className="tap-area font-bold underline underline-offset-2">
              {isZh ? "去填写" : "Add one"}
            </a>
          </p>
        )}

        <section aria-labelledby="routes-heading" className="j-paper p-5 sm:p-7 scroll-mt-20">
          <h2 id="routes-heading" className="font-display text-2xl text-ink">
            {isZh ? "我的路线和分享码" : "My routes and codes"}
          </h2>
          {guides.length === 0 ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-ink-soft">
                {isZh
                  ? "分享码是给路线用的：先做一条路线，再回来为它生成分享码。"
                  : "Codes belong to routes: make a route first, then come back to create codes for it."}
              </p>
              <Link href="/createTravelPlan" className={journalButtonClass("primary")}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                {isZh ? "创建第一条路线" : "Create your first route"}
              </Link>
            </div>
          ) : (
            <ul className="mt-3 divide-y-[1.5px] divide-dashed divide-ink/15">
              {guides.map((route) => {
                const own = ownPackets[String(route.id)];
                const mode = getShareMode(own ?? { ...route, shareType: route.isCodeGated ? "code_gated" : route.shareType });
                const thumb = own?.coverImgUrl?.trim() || getStaticMapCoverUrl(own?.previewCoords, { padding: 24 });
                return (
                  <li key={route.id} className="py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-20 h-14 sm:w-24 sm:h-16 rounded-cover overflow-hidden bg-mat border-[1.5px] border-ink/15 flex-shrink-0 flex items-center justify-center">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb} alt="" loading="lazy" className="w-full h-full object-cover" />
                        ) : (
                          <MapPin className="w-5 h-5 text-mint-deep/60" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-ink truncate">{route.name}</span>
                          <ShareModeBadge mode={mode} isZh={isZh} />
                        </div>
                        <p className="text-xs text-ink-muted mt-1">
                          <Stats
                            items={
                              isZh
                                ? [
                                    [route.views, " 次浏览"],
                                    [route.redeemedCount, " 人兑换"],
                                  ]
                                : [
                                    [route.views, " views"],
                                    [route.redeemedCount, " redeemed"],
                                  ]
                            }
                          />
                          {isZh ? " · 未使用：1 日码 " : " · Unused: "}
                          <Num>{route.unusedDayCodes}</Num>
                          {isZh ? "，永久卡 " : " 1-day, "}
                          <Num>{route.unusedPermCodes}</Num>
                          {isZh ? "" : " permanent"}
                          {route.reviewCount > 0 && ` · ★ ${route.avgRating} (${route.reviewCount})`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <JournalButton variant="paper" onClick={() => openShare(route)} className="px-3.5 text-sm">
                        <Share2 className="w-4 h-4" aria-hidden="true" />
                        {isZh ? "分享方式" : "Sharing"}
                      </JournalButton>
                      <JournalButton variant="paper" onClick={() => openCodes(route)} className="px-3.5 text-sm">
                        <KeyRound className="w-4 h-4 text-peach-deep" aria-hidden="true" />
                        {isZh ? "管理分享码" : "Manage codes"}
                      </JournalButton>
                      {route.isPublic && (
                        <Link
                          href={`/travelPlans/${route.id}`}
                          aria-label={isZh ? `打开「${route.name}」的路线页面` : `Open the page of “${route.name}”`}
                          className={cn(ICON_BUTTON, "text-ink-muted hover:text-ink hover:bg-butter/25")}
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

        {hasSubscriptionCodes && (
        <section
          aria-labelledby="subscription-heading"
          className="j-paper shadow-card px-5 py-4 sm:px-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 scroll-mt-20"
        >
          <div className="min-w-0">
            <h2 id="subscription-heading" className="font-display text-xl text-ink flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-mint-deep" aria-hidden="true" />
              {isZh ? "阅读订阅" : "Subscriptions"}
            </h2>
            <p className="text-xs text-ink-soft mt-1">
              {getPassDescriptionForSubscription(isZh)}
              {" · "}
              <Stats
                items={
                  isZh
                    ? [
                        [subscription.activeSubscribers, " 人订阅中"],
                        [subscription.usedCodes, " 个码已兑换"],
                        [subscription.unusedCodes, " 个未使用"],
                      ]
                    : [
                        [subscription.activeSubscribers, " active"],
                        [subscription.usedCodes, " redeemed"],
                        [subscription.unusedCodes, " unused"],
                      ]
                }
              />
            </p>
            <p className="text-xs text-ink mt-1.5 inline-block rounded-md bg-butter/25 px-2 py-0.5">
              {isZh
                ? "阅读订阅码已停止生成，已生成的码仍可发给读者使用。"
                : "Subscription codes are no longer made; the ones you have still work."}
            </p>
          </div>
          <JournalButton
            variant="paper"
            onClick={() => openCodes("subscription")}
            className="flex-shrink-0 text-sm"
          >
            <KeyRound className="w-4 h-4 text-mint-deep" aria-hidden="true" />
            {isZh ? "查看阅读订阅码" : "View subscription codes"}
          </JournalButton>
        </section>
        )}

        <section aria-labelledby="profile-heading" className="j-paper p-5 sm:p-7 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="profile-heading" className="font-display text-2xl text-ink">
              {isZh ? "创作者名片" : "Creator profile"}
            </h2>
            {hasPublicRoute ? (
              <Link
                href={getCreatorHref({ id: creatorId })}
                className={cn(TEXT_LINK, "inline-flex items-center gap-1 text-sm")}
              >
                {isZh ? "查看我的主页" : "View my page"}
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="text-xs text-ink-muted">
                {isZh ? "公开一条路线后，你的主页才会对外显示" : "Your page goes live once a route is public"}
              </span>
            )}
          </div>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4 max-w-2xl">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className={FIELD_LABEL}>{isZh ? "昵称" : "Display name"}</label>
              <input
                id="profile-name"
                value={profile.displayName}
                maxLength={80}
                onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                className="j-field text-base sm:text-sm"
              />
              <p className={FIELD_HINT}>
                {isZh
                  ? "显示在你的每条路线上，点开是你的主页。不填则显示为「旅行创作者」。在「分享方式」里改昵称，也会改到这里。"
                  : "Shown on each of your routes and links to your page. Left empty, it reads “Travel creator”. Changing it in Sharing changes it here too."}
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="profile-contact" className={FIELD_LABEL}>
                {isZh ? "默认联系方式（所有登录用户可见）" : "Default contact (visible to all signed-in users)"}
              </label>
              <input
                id="profile-contact"
                value={profile.contactInfo}
                maxLength={160}
                placeholder={isZh ? "例如：微信 planpingo / 小红书号" : "e.g. WeChat, Instagram or email"}
                onChange={(e) => setProfile({ ...profile, contactInfo: e.target.value })}
                className="j-field text-base sm:text-sm"
              />
              <p className={FIELD_HINT}>
                {isZh
                  ? "读者通过它联系你。每条路线也可以在「分享方式」里单独填写；留空的路线都用这一项。"
                  : "Readers use it to contact you. A route can have its own contact in Sharing; routes left empty use this one."}
              </p>
              {guides.some((g) => g.creatorContact?.trim()) && (
                <p className={FIELD_HINT}>
                  {isZh ? "单独填了联系方式的路线：" : "Routes with their own contact: "}
                  {guides
                    .filter((g) => g.creatorContact?.trim())
                    .map((g, i) => (
                      <React.Fragment key={g.id}>
                        {i > 0 && (isZh ? "、" : ", ")}
                        <button type="button" onClick={() => openShare(g)} className={TEXT_LINK}>
                          {g.name}
                        </button>
                      </React.Fragment>
                    ))}
                </p>
              )}
              <p className="text-xs text-peach-deep">
                {isZh
                  ? "会公开给所有登录用户（未登录访客看不到），请注意隐私，不要填写身份证号、家庭住址等敏感信息。"
                  : "Visible to every signed-in user (not to visitors who are signed out). Mind your privacy: don't enter ID numbers, home addresses or other sensitive details."}
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="profile-bio" className={FIELD_LABEL}>{isZh ? "简介" : "Bio"}</label>
              <textarea
                id="profile-bio"
                rows={3}
                value={profile.bio}
                onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                className="j-field text-base sm:text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <JournalButton
                type="submit"
                variant={profileDirty ? "primary" : "paper"}
                disabled={!profileDirty}
                loading={savingProfile}
              >
                {!savingProfile && <Save className="w-4 h-4" aria-hidden="true" />}
                {isZh ? "保存名片" : "Save profile"}
              </JournalButton>
              {profileDirty && (
                <span className="text-sm text-ink rounded-md bg-butter/25 px-2 py-0.5" role="status">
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
        <DialogContent className={cn(DIALOG_PAPER, "sm:max-w-xl max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto")}>
          <DialogHeader>
            <DialogTitle className="font-display text-xl sm:text-2xl font-normal leading-snug text-ink pr-6 break-words">{dialogTitle}</DialogTitle>
          </DialogHeader>

          {!activeRoute && (
            <p className="text-sm text-ink-soft leading-relaxed">
              {isZh
                ? `${getPassDescriptionForSubscription(true)}。阅读订阅码已停止生成，下面是已生成的码，仍可发给读者使用。`
                : `${getPassDescriptionForSubscription(false)}. Subscription codes are no longer made; the ones below still work.`}
            </p>
          )}
          {activeRoute && (
          <form onSubmit={handleMint} className="space-y-4">
            <PassTypePicker
              types={ROUTE_PASS_TYPES}
              value={routePassType}
              onChange={handleRoutePassTypeChange}
              isZh={isZh}
              label={isZh ? "权限类型" : "Pass type"}
              costs={codeCosts}
            />

            <div className="grid grid-cols-[110px_1fr] gap-3">
              <div className="space-y-1.5">
                <label htmlFor="mint-count" className={FIELD_LABEL}>{isZh ? "数量" : "Quantity"}</label>
                <input
                  id="mint-count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_CODES_PER_BATCH}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  aria-describedby="mint-cost"
                  aria-invalid={!isCountValid}
                  className="j-field font-round font-semibold tabular-nums text-base"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="mint-note" className={FIELD_LABEL}>{isZh ? "备注（选填）" : "Note (optional)"}</label>
                <input
                  id="mint-note"
                  value={note}
                  maxLength={100}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={isZh ? "例如：小红书第 1 批" : "e.g. Newsletter batch 1"}
                  className="j-field text-base sm:text-sm"
                />
              </div>
            </div>

            {needsGateAck && (
              <div className="rounded-card border-[1.5px] border-dashed border-ink/30 px-3.5 py-3 space-y-2">
                <p className="text-sm font-bold text-ink">{isZh ? "上架前检查" : "Before it is listed"}</p>
                <p className="text-xs text-ink-soft">
                  {isZh
                    ? "生成后这条路线会出现在精选路线里，没码的读者只能看到下面这些。"
                    : "After this the route is listed in Routes, and readers without a code see only the items below."}
                </p>
                <ul className="space-y-1.5">
                  {listingChecks.map((item) => (
                    <li key={item.key} className="flex items-start gap-2 text-xs leading-relaxed">
                      {item.ok ? (
                        <CircleCheck className="w-4 h-4 mt-px flex-shrink-0 text-mint-deep" aria-hidden="true" />
                      ) : (
                        <AlertCircle
                          className={cn("w-4 h-4 mt-px flex-shrink-0", item.optional ? "text-ink-muted" : "text-butter-deep")}
                          aria-hidden="true"
                        />
                      )}
                      <span className={cn("min-w-0 break-words", item.ok ? "text-ink-soft" : item.optional ? "text-ink-muted" : "text-ink")}>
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
              <label className="flex items-start gap-2.5 text-sm text-ink bg-butter/20 border-[1.5px] border-butter-deep rounded-card px-3.5 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gateAcknowledged}
                  onChange={(e) => setGateAcknowledged(e.target.checked)}
                  className="mt-0.5 h-5 w-5 flex-shrink-0 accent-peach-deep"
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
                className={cn("text-sm", !isCountValid || isShort ? "text-peach-deep" : "text-ink-soft")}
                role="status"
              >
                {!isCountValid
                  ? isZh
                    ? `数量需为 1 到 ${MAX_CODES_PER_BATCH}`
                    : `Enter 1 to ${MAX_CODES_PER_BATCH}`
                  : isShort
                  ? isZh
                    ? (
                        <>
                          需要 <Num className="text-current">{cost}</Num> 积分，你有 <Num className="text-current">{balance}</Num>，还差{" "}
                          <Num className="text-current">{cost - balance}</Num>。
                        </>
                      )
                    : (
                        <>
                          Needs <Num className="text-current">{cost}</Num> credits; you have <Num className="text-current">{balance}</Num>,{" "}
                          <Num className="text-current">{cost - balance}</Num> short.{" "}
                        </>
                      )
                  : isZh
                  ? (
                      <>
                        将扣除 <Num>{cost}</Num> 积分，剩余 <Num>{balance - cost}</Num>
                      </>
                    )
                  : (
                      <>
                        Uses <Num>{cost}</Num> credits, <Num>{balance - cost}</Num> left
                      </>
                    )}
                {isShort && (
                  <Link href="/credits" className={TEXT_LINK}>
                    {isZh ? "购买积分" : "Buy credits"}
                  </Link>
                )}
              </p>
              <JournalButton
                type="submit"
                variant="primary"
                loading={minting}
                disabled={
                  !isCountValid ||
                  isShort ||
                  (needsGateAck && !gateAcknowledged)
                }
              >
                {!minting && <Plus className="w-4 h-4" aria-hidden="true" />}
                {confirmSpend
                  ? isZh
                    ? `确认扣除 ${cost} 积分`
                    : `Confirm: use ${cost} credits`
                  : isZh
                  ? "开通 7 天私密访问权限"
                  : "Open 7-day passes"}
              </JournalButton>
            </div>
          </form>
          )}

          <div className="border-t-[1.5px] border-dashed border-ink/20 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-soft">
                {isZh ? (
                  <>
                    共 <Num>{codes.length}</Num> 个，<Num>{unusedCodes.length}</Num> 个未使用
                  </>
                ) : (
                  <>
                    <Num>{unusedCodes.length}</Num> unused of <Num>{codes.length}</Num>
                  </>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <JournalButton
                  variant="paper"
                  size="sm"
                  disabled={unusedCodes.length === 0}
                  onClick={() =>
                    handleCopy(
                      unusedCodes.map((c) => inviteText(c.code)).join("\n\n"),
                      "all",
                      unusedCodes.map((c) => c.code)
                    )
                  }
                  title={isZh ? "每个码附带激活链接，读者点开即可看到预填的分享码" : "Each code comes with a link that opens it pre-filled"}
                  className="tap-area"
                >
                  {copied === "all" ? <Check className="w-4 h-4 text-mint-deep" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  {isZh ? "复制未使用" : "Copy unused"}
                </JournalButton>
                <JournalButton
                  variant="paper"
                  size="sm"
                  disabled={unusedCodes.length === 0}
                  onClick={() =>
                    handleCopy(
                      unusedCodes.map((c) => redeemLink(c.code)).join("\n"),
                      "all-links",
                      unusedCodes.map((c) => c.code)
                    )
                  }
                  title={
                    isZh
                      ? "每个码一条一次性专属邀请链接，读者点开登录即可自动解锁"
                      : "One single-use invite link per code; readers open it and sign in to unlock"
                  }
                  className="tap-area"
                >
                  {copied === "all-links" ? <Check className="w-4 h-4 text-mint-deep" aria-hidden="true" /> : <Link2 className="w-4 h-4" aria-hidden="true" />}
                  {isZh ? "复制邀请链接" : "Copy invite links"}
                </JournalButton>
                <JournalButton
                  variant="paper"
                  size="sm"
                  disabled={unusedCodes.length === 0}
                  onClick={handleExportTxt}
                  title={isZh ? "仅未使用的码，每行一个" : "Unused codes only, one per line"}
                  className="tap-area"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  TXT
                </JournalButton>
                <JournalButton
                  variant="paper"
                  size="sm"
                  disabled={codes.length === 0}
                  onClick={handleExportCsv}
                  title={isZh ? "全部码及状态，含兑换链接" : "All codes with status and redeem links"}
                  className="tap-area"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  CSV
                </JournalButton>
              </div>
            </div>

            {codesLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 text-mint-deep animate-spin" aria-hidden="true" />
              </div>
            ) : codesFailed ? (
              <div role="alert" className="text-center py-6 space-y-2">
                <p className="text-sm text-ink-soft">{isZh ? "分享码没加载出来。" : "Could not load the codes."}</p>
                <JournalButton variant="paper" onClick={() => target && loadCodes(target)}>
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                  {isZh ? "重试" : "Try again"}
                </JournalButton>
              </div>
            ) : codes.length === 0 ? (
              <p className="text-center py-6 text-sm text-ink-muted">
                {isZh ? "还没有生成过分享码" : "No codes generated yet"}
              </p>
            ) : (
              <ul className="divide-y-[1.5px] divide-dashed divide-ink/15 max-h-72 overflow-y-auto">
                {codes.map((c) => (
                  <li key={c.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      {c.usedBy ? (
                        <span translate="no" className="font-round font-semibold tracking-[0.06em] text-ink-muted line-through">
                          {c.code}
                        </span>
                      ) : (
                        <CodeTag className="text-sm">{c.code}</CodeTag>
                      )}
                      <p className="text-xs text-ink-muted truncate mt-1">
                        {getCodeTypeName(c.passType, isZh)}
                        {c.note && ` · ${c.note}`}
                      </p>
                    </div>
                    {c.usedBy ? (
                      <span className="text-xs text-ink-muted flex-shrink-0 text-right tabular-nums">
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
                          onClick={() => handleCopy(inviteText(c.code), c.code, [c.code])}
                          aria-label={isZh ? `复制 ${c.code} 和激活链接` : `Copy ${c.code} with its link`}
                          title={isZh ? "复制分享码和激活链接" : "Copy code with link"}
                          className={cn(ICON_BUTTON, "text-ink-soft hover:text-ink hover:bg-butter/25")}
                        >
                          {copied === c.code ? <Check className="w-4 h-4 text-mint-deep" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(redeemLink(c.code), `link-${c.code}`, [c.code])}
                          aria-label={isZh ? `复制 ${c.code} 的邀请链接` : `Copy invite link for ${c.code}`}
                          title={isZh ? "复制邀请链接" : "Copy invite link"}
                          className={cn(ICON_BUTTON, "text-ink-soft hover:text-ink hover:bg-butter/25")}
                        >
                          {copied === `link-${c.code}` ? (
                            <Check className="w-4 h-4 text-mint-deep" aria-hidden="true" />
                          ) : (
                            <Link2 className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            // Whoever sees the QR code can redeem it, so showing it counts as handing it out
                            if (qrCode !== c.code) markCodesHandedOut([c.code]);
                            setQrCode(qrCode === c.code ? null : c.code);
                          }}
                          aria-expanded={qrCode === c.code}
                          aria-label={isZh ? `${c.code} 的小程序二维码` : `Mini program QR code for ${c.code}`}
                          title={isZh ? "小程序二维码" : "Mini program QR code"}
                          className={cn(ICON_BUTTON, "text-ink-soft hover:text-ink hover:bg-butter/25")}
                        >
                          <QrCode className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  {qrCode === c.code && !c.usedBy && (
                    <div className="py-3">
                      <RouteQr
                        url={redeemLink(c.code)}
                        title={activeRoute?.name || (isZh ? "阅读订阅" : "Reading subscription")}
                        code={c.code}
                        isZh={isZh}
                      />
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
