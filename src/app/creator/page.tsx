"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  Eye,
  Heart,
  TrendingUp,
  Star,
  KeyRound,
  Copy,
  Check,
  Loader2,
  Plus,
  QrCode,
  ExternalLink,
  Save,
  Sparkles,
  CreditCard,
} from "lucide-react";

interface CreatorGuideStat {
  id: number;
  name: string;
  description: string;
  isPublic: boolean;
  price: number;
  currencyCode: string;
  views: number;
  favoritesCount: number;
  salesCount: number;
  revenue: number;
  avgRating: number;
  reviewCount: number;
  unusedCodes: number;
  usedCodes: number;
  updatedAt: string;
}

interface RedeemCodeRow {
  id: number;
  code: string;
  usedBy: string | null;
  usedAt: string | null;
  note: string | null;
  createdAt: string;
}

export default function CreatorStudioPage() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { language } = useLanguageStore();

  const [loading, setLoading] = useState(true);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [summary, setSummary] = useState({
    totalGuides: 0,
    publishedGuides: 0,
    totalViews: 0,
    totalFavorites: 0,
    totalSales: 0,
    totalRevenue: 0,
    avgRating: 0,
    totalReviews: 0,
  });
  const [guides, setGuides] = useState<CreatorGuideStat[]>([]);

  // Creator profile & payment settings
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [paymentQrUrl, setPaymentQrUrl] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Redeem code manager dialog
  const [codeGuide, setCodeGuide] = useState<CreatorGuideStat | null>(null);
  const [codes, setCodes] = useState<RedeemCodeRow[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  const [generatingCodes, setGeneratingCodes] = useState(false);
  const [genCount, setGenCount] = useState(5);
  const [genNote, setGenNote] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const ensureToken = useCallback(async () => {
    let token = useAuthStore.getState().token;
    if (!token) {
      token = await getAccessTokenSilently({ cacheMode: "on" });
      useAuthStore.getState().setToken(token);
    }
    return token;
  }, [getAccessTokenSilently]);

  const fetchDashboard = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      await ensureToken();
      const res = (await http.get("/api/creator/dashboard")) as any;
      if (res?.data) {
        setSummary(res.data.summary);
        setGuides(res.data.guides || []);
        setStripeEnabled(Boolean(res.data.stripeEnabled));
        const p = res.data.profile || {};
        setDisplayName(p.displayName || "");
        setBio(p.bio || "");
        setPaymentQrUrl(p.paymentQrUrl || "");
        setPaymentNote(p.paymentNote || "");
        setContactInfo(p.contactInfo || "");
      }
    } catch (err) {
      console.error("Failed to fetch creator dashboard:", err);
      toast.error(language === "zh" ? "加载创作者看板失败" : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, ensureToken, language]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      fetchDashboard();
    }
  }, [isLoading, isAuthenticated, fetchDashboard]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await ensureToken();
      await http.put("/api/creator/profile", {
        displayName,
        bio,
        paymentQrUrl,
        paymentNote,
        contactInfo,
      });
      toast.success(language === "zh" ? "收款与创作者资料已保存" : "Creator settings saved");
    } catch {
      toast.error(language === "zh" ? "保存失败" : "Failed to save");
    } finally {
      setSavingProfile(false);
    }
  };

  const openCodeManager = async (guide: CreatorGuideStat) => {
    setCodeGuide(guide);
    setCodes([]);
    setCodesLoading(true);
    try {
      await ensureToken();
      const res = (await http.get(`/api/creator/guides/${guide.id}/codes`)) as any;
      setCodes(res?.data || []);
    } catch {
      toast.error(language === "zh" ? "获取兑换码失败" : "Failed to load codes");
    } finally {
      setCodesLoading(false);
    }
  };

  const handleGenerateCodes = async () => {
    if (!codeGuide) return;
    setGeneratingCodes(true);
    try {
      await ensureToken();
      const res = (await http.post(`/api/creator/guides/${codeGuide.id}/codes`, {
        count: genCount,
        note: genNote,
      })) as any;
      toast.success(
        language === "zh"
          ? `已生成 ${res?.data?.length || genCount} 个一次性兑换码`
          : `Generated ${res?.data?.length || genCount} codes`
      );
      setGenNote("");
      await openCodeManager(codeGuide);
      fetchDashboard();
    } catch {
      toast.error(language === "zh" ? "生成失败" : "Failed to generate codes");
    } finally {
      setGeneratingCodes(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(text);
      toast.success(language === "zh" ? "已复制到剪贴板" : "Copied!");
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      toast.error(language === "zh" ? "复制失败" : "Copy failed");
    }
  };

  if (isLoading || (isAuthenticated && loading)) {
    return (
      <div className="w-full h-[calc(100vh-4rem)] flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-purple-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="w-full h-[calc(100vh-4rem)] flex flex-col items-center justify-center gap-4 px-4">
        <h1 className="text-2xl font-bold text-gray-800">
          {language === "zh" ? "请先登录进入创作者中心" : "Log in to access Creator Studio"}
        </h1>
        <Button
          onClick={() => loginWithRedirect()}
          className="bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0 rounded-xl px-6"
        >
          {language === "zh" ? "立即登录" : "Log In"}
        </Button>
      </div>
    );
  }

  const unusedCodesList = codes.filter((c) => !c.usedBy);

  return (
    <div className="w-full min-h-screen pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-100 text-purple-700 text-xs font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              {language === "zh" ? "创作者商业化控制台" : "Creator Studio"}
            </div>
            <h1 className="text-3xl font-extrabold text-gray-900">
              {language === "zh" ? "创作者中心" : "Creator Dashboard"}
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              {language === "zh"
                ? "查看攻略浏览、收藏、销量收益，管理微信/支付宝收款码与一次性兑换码"
                : "Track views, favorites, sales, revenue, payment QR and one-time redeem codes"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/packets">
              <Button variant="outline" className="rounded-xl">
                {language === "zh" ? "管理我的行程" : "My Plans"}
              </Button>
            </Link>
            <Link href="/travelPlans">
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0 rounded-xl">
                {language === "zh" ? "查看攻略市场" : "Marketplace"}
              </Button>
            </Link>
          </div>
        </div>

        {/* 4 KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="rounded-2xl border-purple-100 bg-white/90">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
                <span>{language === "zh" ? "累计收益（估算）" : "Est. Revenue"}</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2">
                ¥{summary.totalRevenue.toFixed(2)}
              </p>
              <p className="text-xs text-emerald-600 mt-1">
                {summary.totalSales} {language === "zh" ? "次解锁/购买" : "unlocks"}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-purple-100 bg-white/90">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
                <span>{language === "zh" ? "总浏览量" : "Total Views"}</span>
                <Eye className="w-4 h-4 text-sky-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2">
                {summary.totalViews}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {summary.publishedGuides}/{summary.totalGuides}{" "}
                {language === "zh" ? "已上架市场" : "published"}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-purple-100 bg-white/90">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
                <span>{language === "zh" ? "总收藏数" : "Favorites"}</span>
                <Heart className="w-4 h-4 text-pink-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2">
                {summary.totalFavorites}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {language === "zh" ? "高意向潜客收藏" : "Saved by travelers"}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-purple-100 bg-white/90">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
                <span>{language === "zh" ? "综合口碑评分" : "Avg Rating"}</span>
                <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2">
                {summary.avgRating > 0 ? summary.avgRating.toFixed(1) : "—"}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {summary.totalReviews} {language === "zh" ? "条买家评价" : "reviews"}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Main 2-Column Layout: Guide Performance + Creator Payment Profile */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols: Guides & Redeem Codes Table */}
          <Card className="lg:col-span-2 rounded-2xl border-purple-100 bg-white/95">
            <CardHeader className="border-b border-gray-100 pb-4">
              <CardTitle className="text-lg font-bold flex items-center justify-between">
                <span>{language === "zh" ? "我的攻略数据 & 兑换码分发" : "Guides & Redeem Codes"}</span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full",
                    stripeEnabled
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  )}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {stripeEnabled
                    ? "Stripe 已启用"
                    : language === "zh"
                    ? "当前模式：收款码 + 兑换码"
                    : "Mode: QR + Redeem Codes"}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {guides.length === 0 ? (
                <div className="text-center py-12 text-sm text-gray-400">
                  {language === "zh" ? "还没有创建行程，快去创建第一份攻略吧！" : "No guides yet."}
                </div>
              ) : (
                <div className="space-y-3">
                  {guides.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl border border-gray-100 hover:border-purple-200 bg-gray-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={g.isPublic ? `/travelPlans/${g.id}` : `/createTravelPlan?packetId=${g.id}`}
                            className="font-bold text-gray-900 hover:text-purple-600 truncate"
                          >
                            {g.name}
                          </Link>
                          {g.isPublic ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                              {g.price > 0 ? `¥${g.price}` : language === "zh" ? "免费上架" : "Free"}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 text-[10px] font-semibold">
                              {language === "zh" ? "未上架" : "Draft"}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 mt-1.5">
                          <span>👁 {g.views}</span>
                          <span>❤️ {g.favoritesCount}</span>
                          <span>🛒 {g.salesCount}</span>
                          <span className="font-semibold text-emerald-600">¥{g.revenue}</span>
                          {g.reviewCount > 0 && <span>★ {g.avgRating} ({g.reviewCount})</span>}
                          <span className="text-purple-600">
                            🔑 {language === "zh" ? `可用码 ${g.unusedCodes} / 已用 ${g.usedCodes}` : `Codes ${g.unusedCodes}/${g.usedCodes}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openCodeManager(g)}
                          className="h-8 rounded-xl text-xs border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100"
                        >
                          <KeyRound className="w-3.5 h-3.5 mr-1" />
                          {language === "zh" ? "兑换码" : "Codes"}
                        </Button>
                        {g.isPublic && (
                          <Link href={`/travelPlans/${g.id}`}>
                            <Button size="icon" variant="ghost" className="w-8 h-8 rounded-xl text-gray-400 hover:text-purple-600">
                              <ExternalLink className="w-4 h-4" />
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Right col: Creator Payment QR & Bio Settings */}
          <Card className="rounded-2xl border-purple-100 bg-white/95">
            <CardHeader className="border-b border-gray-100 pb-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <QrCode className="w-5 h-5 text-purple-600" />
                {language === "zh" ? "收款码与作者名片" : "Payment QR & Profile"}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="space-y-1">
                  <Label className="text-xs">{language === "zh" ? "创作者昵称" : "Display Name"}</Label>
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={language === "zh" ? "例如：成都土著旅行官" : "Your creator name"}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{language === "zh" ? "个人简介" : "Bio"}</Label>
                  <Textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={language === "zh" ? "专注深度自由行攻略，每一站亲测踩点…" : "Short bio"}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {language === "zh" ? "微信/支付宝收款码图片链接（可选）" : "Payment QR Image URL"}
                  </Label>
                  <Input
                    value={paymentQrUrl}
                    onChange={(e) => setPaymentQrUrl(e.target.value)}
                    placeholder="https://..."
                  />
                  {paymentQrUrl && (
                    <div className="mt-2 flex justify-center bg-gray-50 p-2 rounded-xl border border-gray-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={paymentQrUrl} alt="QR preview" className="w-28 h-28 object-contain rounded" />
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {language === "zh" ? "收款引导文案" : "Payment Instructions"}
                  </Label>
                  <Textarea
                    rows={2}
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder={
                      language === "zh"
                        ? "例如：微信扫码付款后，添加下方微信备注攻略名，秒发一次性兑换码！"
                        : "Instructions shown to buyers in unlock modal"
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{language === "zh" ? "微信号 / 联系方式" : "Contact Info"}</Label>
                  <Input
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder={language === "zh" ? "例如：WeChat: planpingo_vip" : "WeChat / Email /小红书"}
                  />
                </div>
                <Button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
                >
                  {savingProfile ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <Save className="w-4 h-4 mr-1.5" />
                  )}
                  {language === "zh" ? "保存收款与名片设置" : "Save Settings"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Redeem Code Manager Dialog */}
      <Dialog open={!!codeGuide} onOpenChange={(open) => !open && setCodeGuide(null)}>
        <DialogContent className="sm:max-w-[520px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="w-5 h-5 text-amber-500" />
              {language === "zh" ? `兑换码管理：${codeGuide?.name}` : `Redeem Codes: ${codeGuide?.name}`}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Batch Generator */}
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-amber-900">
                {language === "zh" ? "批量生成一次性兑换码（一码一人，核销后自动失效）" : "Generate One-Time Redeem Codes"}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {[1, 5, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setGenCount(n)}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-semibold border transition",
                      genCount === n
                        ? "border-amber-500 bg-amber-500 text-white"
                        : "border-amber-200 bg-white text-amber-800"
                    )}
                  >
                    {n} {language === "zh" ? "个" : "codes"}
                  </button>
                ))}
                <Input
                  value={genNote}
                  onChange={(e) => setGenNote(e.target.value)}
                  placeholder={language === "zh" ? "备注（如：小红书批次1）" : "Note (optional)"}
                  className="flex-1 h-8 text-xs bg-white min-w-[140px]"
                />
                <Button
                  size="sm"
                  disabled={generatingCodes}
                  onClick={handleGenerateCodes}
                  className="h-8 rounded-lg bg-amber-500 hover:bg-amber-600 text-white border-0 text-xs"
                >
                  {generatingCodes ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 mr-1" />
                  )}
                  {language === "zh" ? "立即生成" : "Generate"}
                </Button>
              </div>
            </div>

            {/* Copy all unused button */}
            {unusedCodesList.length > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">
                  {language === "zh"
                    ? `共 ${codes.length} 个（可用 ${unusedCodesList.length} 个）`
                    : `${unusedCodesList.length} unused of ${codes.length}`}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy(unusedCodesList.map((c) => c.code).join("\n"))}
                  className="h-7 text-xs rounded-lg"
                >
                  <Copy className="w-3 h-3 mr-1" />
                  {language === "zh" ? "复制全部可用码" : "Copy All Unused"}
                </Button>
              </div>
            )}

            {/* Codes List */}
            {codesLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 text-purple-500 animate-spin" />
              </div>
            ) : codes.length === 0 ? (
              <p className="text-center py-6 text-xs text-gray-400">
                {language === "zh" ? "还没有生成过兑换码，点击上方按钮生成" : "No codes generated yet"}
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {codes.map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      "flex items-center justify-between px-3 py-2 rounded-xl border text-xs",
                      c.usedBy
                        ? "bg-gray-50 border-gray-100 text-gray-400"
                        : "bg-white border-purple-100 text-gray-800"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <code className={cn("font-mono font-bold", c.usedBy && "line-through")}>
                        {c.code}
                      </code>
                      {c.note && <span className="text-[10px] text-gray-400 truncate">({c.note})</span>}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {c.usedBy ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-200 text-gray-500 font-medium">
                          {language === "zh" ? "已核销" : "Used"}
                        </span>
                      ) : (
                        <>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 font-medium">
                            {language === "zh" ? "可用" : "Active"}
                          </span>
                          <button
                            onClick={() => handleCopy(c.code)}
                            className="p-1 rounded hover:bg-purple-50 text-purple-600"
                            title="Copy"
                          >
                            {copiedCode === c.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
