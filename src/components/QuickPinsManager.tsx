"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import CreateMarkerDialog from "@/components/dialogs/createMarkerDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  Crosshair,
  ListChecks,
  Loader2,
  MapPin,
  Pencil,
  Trash2,
  Plus,
  Search,
  Ticket,
  Clock,
  ImageIcon,
  X,
} from "lucide-react";

export interface QuickMarkerItem {
  id: number;
  title: string;
  description: string;
  type: string;
  lng: string;
  lat: string;
  address?: string | null;
  createdAt: string;
  updatedAt?: string;
}

interface Props {
  /**
   * "fab" = Floating GPS Quick Pin + List button on /packets
   * "picker" =Controlled dialog or trigger inside /createTravelPlan editor to insert pins into itinerary
   */
  variant?: "fab" | "picker";
  /** Controlled open state for picker dialog */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Label for target day when picking into editor, e.g. "第1天" */
  targetDayLabel?: string;
  /** Callback when user picks a quick pin to insert into the active itinerary day */
  onPickMarker?: (pin: QuickMarkerItem) => void;
}

async function reverseGeocodePlace(
  lng: number,
  lat: number,
  lang: "zh" | "en"
): Promise<{ suggestedTitle: string; address: string }> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return { suggestedTitle: "", address: "" };
  try {
    const resp = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?limit=1&language=${
        lang === "zh" ? "zh-Hans" : "en"
      }&access_token=${token}`
    );
    if (!resp.ok) return { suggestedTitle: "", address: "" };
    const data = await resp.json();
    const feat = data?.features?.[0];
    if (!feat) return { suggestedTitle: "", address: "" };
    return {
      suggestedTitle: typeof feat.text === "string" ? feat.text : "",
      address: typeof feat.place_name === "string" ? feat.place_name : "",
    };
  } catch {
    return { suggestedTitle: "", address: "" };
  }
}

export const QuickPinsManager: React.FC<Props> = ({
  variant = "fab",
  open: controlledOpen,
  onOpenChange,
  targetDayLabel,
  onPickMarker,
}) => {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  const [internalListOpen, setInternalListOpen] = useState(false);
  const listOpen = controlledOpen !== undefined ? controlledOpen : internalListOpen;
  const setListOpen = useCallback(
    (val: boolean) => {
      if (onOpenChange) onOpenChange(val);
      else setInternalListOpen(val);
    },
    [onOpenChange]
  );

  const [pins, setPins] = useState<QuickMarkerItem[]>([]);
  const [loadingPins, setLoadingPins] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Create / Edit dialog state (reuses exact CreateMarkerDialog!)
  const [markerDialogOpen, setMarkerDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
  const [pendingGps, setPendingGps] = useState<{
    lng: number;
    lat: number;
    suggestedTitle: string;
    address: string;
  } | null>(null);
  const [pinToDelete, setPinToDelete] = useState<QuickMarkerItem | null>(null);
  // Separate from the pin, so its name stays readable while the dialog fades out
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editingPin, setEditingPin] = useState<QuickMarkerItem | null>(null);

  const ensureToken = useCallback(async () => {
    let token = useAuthStore.getState().token;
    if (!token) {
      token = await getAccessTokenSilently({ cacheMode: "on" });
      useAuthStore.getState().setToken(token);
    }
    return token;
  }, [getAccessTokenSilently]);

  const fetchQuickPins = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingPins(true);
    try {
      await ensureToken();
      const res = (await http.get("/api/quick-markers")) as any;
      if (Array.isArray(res?.data)) {
        setPins(res.data);
      }
    } catch (err) {
      console.error("Failed to fetch quick pins:", err);
    } finally {
      setLoadingPins(false);
    }
  }, [isAuthenticated, ensureToken]);

  useEffect(() => {
    if (isAuthenticated && (variant === "fab" || listOpen)) {
      fetchQuickPins();
    }
  }, [isAuthenticated, variant, listOpen, fetchQuickPins]);

  // Trigger live GPS positioning -> open CreateMarkerDialog
  const handleTriggerGpsQuickPin = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      toast.error(isZh ? "当前浏览器不支持 GPS 定位" : "Geolocation is not supported");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lng = pos.coords.longitude;
        const lat = pos.coords.latitude;
        const geo = await reverseGeocodePlace(lng, lat, language);
        setLocatingGps(false);
        setEditingPin(null);
        setDialogMode("create");
        setPendingGps({
          lng,
          lat,
          suggestedTitle: geo.suggestedTitle,
          address: geo.address,
        });
        setMarkerDialogOpen(true);
        toast.success(
          isZh
            ? `已定位当前位置 (${lat.toFixed(4)}, ${lng.toFixed(4)})`
            : `GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)})`
        );
      },
      (err) => {
        setLocatingGps(false);
        const msg =
          err.code === 1
            ? isZh
              ? "定位权限被拒绝，请在浏览器/手机设置中允许定位权限"
              : "Location permission denied"
            : isZh
            ? "GPS 定位超时或失败，请到开阔处重试"
            : "Failed to acquire GPS position";
        toast.error(msg);
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  }, [isZh, language]);

  const handleDialogConfirm = async (title: string, description: string, type?: string) => {
    try {
      await ensureToken();
      if (dialogMode === "edit" && editingPin) {
        const res = (await http.put(`/api/quick-markers/${editingPin.id}`, {
          title,
          description,
          type: type || editingPin.type || "studio",
        })) as any;
        if (res?.data) {
          setPins((prev) => prev.map((p) => (p.id === editingPin.id ? res.data : p)));
          toast.success(isZh ? "快捷标记已更新" : "Quick pin updated");
        }
      } else if (pendingGps) {
        const res = (await http.post("/api/quick-markers", {
          title,
          description,
          type: type || "studio",
          lng: pendingGps.lng,
          lat: pendingGps.lat,
          address: pendingGps.address,
        })) as any;
        if (res?.data) {
          setPins((prev) => [res.data, ...prev]);
          toast.success(
            isZh
              ? "快捷标记已保存！可在快捷标记列表查看或在路线编辑中直接使用"
              : "Quick pin saved!"
          );
        }
      }
    } catch (err) {
      console.error("Failed to save quick pin:", err);
      toast.error(isZh ? "保存快捷标记失败，请重试" : "Failed to save quick pin");
    }
  };

  const handleDeletePin = async (id: number) => {
    setDeleting(true);
    try {
      await ensureToken();
      await http.delete(`/api/quick-markers/${id}`);
      setPins((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteOpen(false);
      toast.success(isZh ? "已删除快捷标记" : "Quick pin deleted");
    } catch {
      // The dialog stays open so the user can try again
      toast.error(isZh ? "删除失败，请重试" : "Failed to delete, please try again");
    } finally {
      setDeleting(false);
    }
  };

  const filteredPins = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return pins;
    return pins.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.address || "").toLowerCase().includes(q)
    );
  }, [pins, searchText]);

  const formatDate = (raw: string) =>
    new Date(raw).toLocaleString(isZh ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  if (!isAuthenticated) return null;

  return (
    <>
      {/* Floating Quick Pin & List Pill on /packets */}
      {variant === "fab" && (
        <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] right-4 sm:right-6 z-40 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setListOpen(true)}
            className="h-12 px-4 rounded-2xl bg-white hover:bg-purple-50 text-gray-800 border border-purple-200 shadow-lg flex items-center gap-2 text-xs sm:text-sm font-bold transition-all active:scale-95"
          >
            <ListChecks className="w-4 h-4 text-purple-600" />
            <span>{isZh ? "快捷标记列表" : "Quick Pins"}</span>
            {pins.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 text-[11px] font-extrabold">
                {pins.length}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={locatingGps}
            onClick={handleTriggerGpsQuickPin}
            className="h-12 px-5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white shadow-lg flex items-center gap-2 text-xs sm:text-sm font-extrabold transition-all active:scale-95 disabled:opacity-75"
          >
            {locatingGps ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Crosshair className="w-4 h-4" />
            )}
            <span>
              {locatingGps
                ? isZh
                  ? "GPS 定位中…"
                  : "Locating…"
                : isZh
                ? "快捷标记"
                : "Quick Pin"}
            </span>
          </button>
        </div>
      )}

      {/* Quick Pins List & Picker Modal */}
      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] supports-[height:1dvh]:max-h-[85dvh] flex flex-col rounded-3xl p-0 overflow-hidden">
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-gray-100 flex-shrink-0">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div className="min-w-0">
                <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-gray-900">
                  <div className="w-7 h-7 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                  <span className="truncate">
                    {variant === "picker"
                      ? isZh
                        ? "快捷标记（新建 / 选用）"
                        : "Quick Pins (Capture & Use)"
                      : isZh
                      ? "我的快捷标记列表"
                      : "My GPS Quick Pins"}
                  </span>
                </DialogTitle>
                <p className="text-[11px] text-gray-500 mt-1">
                  {isZh
                    ? "可点右上角按当前 GPS 位置新建标记，或直接选用下方标记加入行程"
                    : "Capture your live GPS spot top-right, or insert any saved pin below"}
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                disabled={locatingGps}
                onClick={handleTriggerGpsQuickPin}
                className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white border-0 text-xs h-8 px-3 flex-shrink-0"
              >
                {locatingGps ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 mr-1" />
                )}
                {isZh ? "GPS 记当前位置" : "Pin GPS Now"}
              </Button>
            </div>

            {/* Search Input */}
            <div className="relative mt-3">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  isZh ? "搜索快捷标记名称、贴士或地址…" : "Search quick pins by title or notes…"
                }
                className="pl-8 pr-8 h-9 text-xs rounded-xl bg-gray-50 border-gray-200"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText("")}
                  className="absolute right-0 top-1/2 -translate-y-1/2 p-3 text-gray-500 hover:text-gray-700"
                  aria-label={isZh ? "清空搜索" : "Clear search"}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </DialogHeader>

          {/* List Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
            {loadingPins ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-7 h-7 text-purple-600 animate-spin" />
              </div>
            ) : filteredPins.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-500 flex items-center justify-center mx-auto">
                  <Crosshair className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-gray-800">
                  {isZh ? "还没有快捷标记" : "No quick pins saved yet"}
                </p>
                <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                  {isZh
                    ? "旅行途中点击「快捷标记」，即可直接按当前 GPS 位置记录景点、美食、门票与避坑贴士，回来写行程时一键导入！"
                    : "Tap Quick Pin while traveling to capture your live GPS spot with notes & photos, then drop them straight into any itinerary!"}
                </p>
              </div>
            ) : (
              filteredPins.map((pin) => {
                const meta = parseMarkerDescription(pin.description);
                const photoCount = meta.images?.length || 0;
                return (
                  <div
                    key={pin.id}
                    className="rounded-2xl border border-gray-100 hover:border-purple-200 bg-white p-3.5 shadow-sm transition-all flex items-start gap-3"
                  >
                    {/* Marker Category Icon */}
                    <div className="w-10 h-10 rounded-xl bg-purple-50/70 border border-purple-100 flex items-center justify-center flex-shrink-0 p-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/markers/resized/${pin.type || "studio"}.png`}
                        alt={pin.type}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-gray-900 truncate">{pin.title}</h4>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium">
                          {getMarkerLabel(pin.type || "studio", language)}
                        </span>
                      </div>

                      {meta.summary && (
                        <p className="text-xs text-gray-600 mt-1 line-clamp-2 leading-relaxed">
                          {meta.summary}
                        </p>
                      )}

                      {/* Rich metadata pills */}
                      {(meta.ticket || meta.duration || photoCount > 0 || (meta.tags && meta.tags.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px]">
                          {meta.ticket && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">
                              <Ticket className="w-2.5 h-2.5" /> {meta.ticket}
                            </span>
                          )}
                          {meta.duration && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700">
                              <Clock className="w-2.5 h-2.5" /> {meta.duration}
                            </span>
                          )}
                          {photoCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-pink-50 text-pink-700">
                              <ImageIcon className="w-2.5 h-2.5" /> {photoCount}
                            </span>
                          )}
                          {meta.tags?.slice(0, 3).map((tg) => (
                            <span
                              key={tg}
                              className="px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-600"
                            >
                              #{tg}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="text-[11px] text-gray-500 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {pin.address ? (
                          <span className="truncate max-w-[240px]">{pin.address}</span>
                        ) : (
                          <span className="font-mono">
                            {Number(pin.lat).toFixed(4)}, {Number(pin.lng).toFixed(4)}
                          </span>
                        )}
                        <span>·</span>
                        <span>{formatDate(pin.createdAt)}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {onPickMarker && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            onPickMarker(pin);
                          }}
                          className="h-8 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white border-0 text-xs font-bold"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          {targetDayLabel
                            ? isZh
                              ? `加入${targetDayLabel}`
                              : `Add`
                            : isZh
                            ? "使用"
                            : "Use"}
                        </Button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingPin(pin);
                          setDialogMode("edit");
                          setMarkerDialogOpen(true);
                        }}
                        className="p-2 rounded-xl text-gray-500 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                        title={isZh ? "编辑" : "Edit"}
                        aria-label={isZh ? "编辑" : "Edit"}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPinToDelete(pin);
                          setConfirmDeleteOpen(true);
                        }}
                        className="p-2 rounded-xl text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title={isZh ? "删除" : "Delete"}
                        aria-label={isZh ? "删除" : "Delete"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation: quick pins cannot be restored */}
      <Dialog
        open={confirmDeleteOpen}
        onOpenChange={(next) => !next && !deleting && setConfirmDeleteOpen(false)}
      >
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>{isZh ? "删除这个快捷标记？" : "Delete this quick pin?"}</DialogTitle>
            <DialogDescription className="break-words">
              {isZh
                ? `「${pinToDelete?.title ?? ""}」删除后无法恢复。`
                : `"${pinToDelete?.title ?? ""}" cannot be restored after deletion.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            {/* Focused first, so Enter never deletes */}
            <Button variant="outline" autoFocus disabled={deleting} onClick={() => setConfirmDeleteOpen(false)}>
              {isZh ? "取消" : "Cancel"}
            </Button>
            <Button
              disabled={deleting}
              onClick={() => pinToDelete && handleDeletePin(pinToDelete.id)}
              className="bg-red-600 hover:bg-red-700 text-white border-0"
            >
              {deleting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />}
              {isZh ? "删除" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Identical Rich Marker Editor Dialog */}
      <CreateMarkerDialog
        open={markerDialogOpen}
        setCreateMarkerDialogDisplayStatus={setMarkerDialogOpen}
        onOpenChange={setMarkerDialogOpen}
        mode={dialogMode}
        initialTitle={
          dialogMode === "edit" ? editingPin?.title || "" : pendingGps?.suggestedTitle || ""
        }
        initialDescription={
          dialogMode === "edit"
            ? editingPin?.description || ""
            : pendingGps?.address
            ? isZh
              ? `定位地址：${pendingGps.address}`
              : `Address: ${pendingGps.address}`
            : ""
        }
        initialType={dialogMode === "edit" ? editingPin?.type || "studio" : "studio"}
        onconfirm={handleDialogConfirm}
      />
    </>
  );
};
