"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { reverseGeocode } from "@/lib/reverseGeocode";
import { getMarkerLabel } from "@/constant";
import PlaceTypeIcon from "@/components/PlaceTypeIcon";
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
  Loader2,
  RotateCw,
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
   * "manager" = the list on /packets, opened from the page header; it loads the pins up front.
   * "fab" = older name for "manager". The floating "pin where I am" button was dropped because on
   *   phones it covered the route cards' delete buttons; pinning the current location is in the list.
   * "picker" = controlled dialog inside the editor that adds a pin to the current day.
   */
  variant?: "manager" | "fab" | "picker";
  /** Controlled open state for picker dialog */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Label for target day when picking into editor, e.g. "第1天" */
  targetDayLabel?: string;
  /** Callback when user picks a quick pin to insert into the active itinerary day */
  onPickMarker?: (pin: QuickMarkerItem) => void;
}

export const QuickPinsManager: React.FC<Props> = ({
  variant = "manager",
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
  /** A failed load is not "no pins yet": it gets its own message and a retry */
  const [pinsFailed, setPinsFailed] = useState(false);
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
    setPinsFailed(false);
    try {
      await ensureToken();
      const res = (await http.get("/api/quick-markers")) as any;
      if (Array.isArray(res?.data)) {
        setPins(res.data);
      }
    } catch (err) {
      console.error("Failed to fetch quick pins:", err);
      setPinsFailed(true);
    } finally {
      setLoadingPins(false);
    }
  }, [isAuthenticated, ensureToken]);

  useEffect(() => {
    if (isAuthenticated && (variant !== "picker" || listOpen)) {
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
        const geo = await reverseGeocode(lng, lat, language);
        setLocatingGps(false);
        setEditingPin(null);
        setDialogMode("create");
        setPendingGps({
          lng,
          lat,
          suggestedTitle: geo.name,
          address: geo.address,
        });
        setMarkerDialogOpen(true);
      },
      (err) => {
        setLocatingGps(false);
        const msg =
          err.code === 1
            ? isZh
              ? "没有定位权限。请在浏览器或手机设置里允许本网站使用位置。"
              : "Location access is off. Allow this site to use your location in the browser or phone settings."
            : isZh
            ? "没能定位到你，请到开阔处再试一次。"
            : "Could not find your location. Try again somewhere more open.";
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
          toast.success(isZh ? "已保存快捷标记" : "Quick pin saved");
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
              ? "已存为快捷标记。做路线时，在「+ 地点」里选「从快捷标记添加」就能用。"
              : "Saved as a quick pin. When editing a route, use + Place, then Add from quick pins."
          );
        }
      }
    } catch (err) {
      console.error("Failed to save quick pin:", err);
      toast.error(isZh ? "快捷标记没保存成功，请再试一次" : "Could not save the quick pin. Try again");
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
      {/* Quick Pins List & Picker Modal */}
      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] supports-[height:1dvh]:max-h-[85dvh] flex flex-col rounded-3xl p-0 overflow-hidden">
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-gray-100 flex-shrink-0">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold text-gray-900 leading-snug">
                  {isZh ? "快捷标记" : "Quick pins"}
                </DialogTitle>
                <p className="text-xs text-gray-500 mt-1">
                  {variant === "picker"
                    ? isZh
                      ? `选一个加入${targetDayLabel || "当前这一天"}，或先记下你现在的位置。`
                      : `Add one to ${targetDayLabel || "this day"}, or pin where you are now.`
                    : isZh
                    ? "在路上记下的地点。做路线时可以直接加进去。"
                    : "Places you pinned on the go. Add them when you edit a route."}
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                disabled={locatingGps}
                onClick={handleTriggerGpsQuickPin}
                className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 text-sm h-11 px-3.5 flex-shrink-0"
              >
                {locatingGps ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />
                ) : (
                  <Crosshair className="w-4 h-4 mr-1.5" aria-hidden="true" />
                )}
                {locatingGps ? (isZh ? "定位中…" : "Locating…") : isZh ? "记下当前位置" : "Pin my location"}
              </Button>
            </div>

            {/* Search Input */}
            <div className="relative mt-3">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                aria-label={isZh ? "搜索快捷标记" : "Search quick pins"}
                placeholder={
                  isZh ? "搜名称、贴士或地址…" : "Search by name, notes or address…"
                }
                className="pl-8 pr-10 h-10 text-sm rounded-xl bg-gray-50 border-gray-200"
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
              <div role="status" aria-label={isZh ? "加载中" : "Loading"} className="py-12 flex justify-center">
                <Loader2 className="w-7 h-7 text-brand-600 animate-spin" aria-hidden="true" />
              </div>
            ) : pinsFailed && pins.length === 0 ? (
              <div role="alert" className="text-center py-12 px-4 space-y-3">
                <p className="text-sm text-gray-600">{isZh ? "快捷标记没加载出来。" : "Could not load your quick pins."}</p>
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => fetchQuickPins()}>
                  <RotateCw className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  {isZh ? "重试" : "Try again"}
                </Button>
              </div>
            ) : filteredPins.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-2">
                <p className="text-sm font-semibold text-gray-800">
                  {searchText.trim()
                    ? isZh
                      ? `没有找到「${searchText.trim()}」`
                      : `Nothing matches "${searchText.trim()}"`
                    : isZh
                    ? "还没有快捷标记"
                    : "No quick pins yet"}
                </p>
                {!searchText.trim() && (
                  <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                    {isZh
                      ? "走到一个想记的地方时，点上面的「记下当前位置」，写上名字和贴士。做路线时可以把它加进任意一天。"
                      : "When you reach a place worth keeping, tap Pin my location above and add a name and tips. You can add it to any day of a route later."}
                  </p>
                )}
              </div>
            ) : (
              filteredPins.map((pin) => {
                const meta = parseMarkerDescription(pin.description);
                const photoCount = meta.images?.length || 0;
                return (
                  <div
                    key={pin.id}
                    className="rounded-2xl border border-gray-100 hover:border-brand-200 bg-white p-3.5 shadow-sm transition-all flex items-start gap-3"
                  >
                    {/* Marker Category Icon */}
                    <div className="w-10 h-10 rounded-xl bg-brand-50/70 border border-brand-100 flex items-center justify-center flex-shrink-0">
                      <PlaceTypeIcon type={pin.type} size={30} />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-gray-900 truncate">{pin.title}</h4>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium">
                          {getMarkerLabel(pin.type, language)}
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
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gray-200 bg-gray-50 text-gray-700">
                              <Ticket className="w-3 h-3 text-brand-600" aria-hidden="true" /> {meta.ticket}
                            </span>
                          )}
                          {meta.duration && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gray-200 bg-gray-50 text-gray-700">
                              <Clock className="w-3 h-3 text-brand-600" aria-hidden="true" /> {meta.duration}
                            </span>
                          )}
                          {photoCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gray-200 bg-gray-50 text-gray-700">
                              <ImageIcon className="w-3 h-3 text-brand-600" aria-hidden="true" />
                              {isZh ? `${photoCount} 张照片` : `${photoCount} photo${photoCount > 1 ? "s" : ""}`}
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

                      {/* The address is the readable location; raw coordinates mean nothing to people */}
                      <div className="text-[11px] text-gray-500 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {pin.address && <span className="truncate max-w-[240px]">{pin.address}</span>}
                        {pin.address && <span aria-hidden="true">·</span>}
                        <span>{isZh ? `记于 ${formatDate(pin.createdAt)}` : `Pinned ${formatDate(pin.createdAt)}`}</span>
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
                          className="h-10 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 text-xs font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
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
                        className="tap-area h-10 w-10 flex items-center justify-center rounded-xl text-gray-500 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                        title={isZh ? "编辑" : "Edit"}
                        aria-label={isZh ? `编辑「${pin.title}」` : `Edit "${pin.title}"`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPinToDelete(pin);
                          setConfirmDeleteOpen(true);
                        }}
                        className="tap-area h-10 w-10 flex items-center justify-center rounded-xl text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title={isZh ? "删除" : "Delete"}
                        aria-label={isZh ? `删除「${pin.title}」` : `Delete "${pin.title}"`}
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
        // The address is stored on its own; the notes stay the creator's own words
        initialDescription={dialogMode === "edit" ? editingPin?.description || "" : ""}
        initialType={dialogMode === "edit" ? editingPin?.type || "studio" : "studio"}
        confirmLabel={isZh ? "保存" : "Save"}
        onconfirm={handleDialogConfirm}
      />
    </>
  );
};
