"use client";

import { useState, Suspense, useEffect, useRef } from "react";
import { DayTrack } from "./Track";
import { Button } from "../ui/button";
import _ from "lodash";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  Plus,
  Pencil,
  Trash2,
  Map as MapIcon,
  Save,
  Loader2,
  Navigation,
  Clock,
  Route,
  Sparkles,
  Store,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  PointerSensor,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { SortableTrack } from "./SortableTrack";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useAuth0 } from "@auth0/auth0-react";
import { useRouter } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { toast } from "@/components/ui/toaster";

export const DAY_COLORS = [
  "#7C3AED", // violet
  "#0EA5E9", // sky
  "#10B981", // emerald
  "#F59E0B", // amber
  "#EF4444", // red
  "#EC4899", // pink
  "#6366F1", // indigo
  "#14B8A6", // teal
];

export interface TransitStep {
  type: "walk" | "subway" | "bus" | "railway";
  line?: string;
  from?: string;
  to?: string;
  stops?: number;
  distance?: number;
  duration?: number;
  text: string;
}

export interface RouteLegStat {
  distance: number; // meters
  duration: number; // seconds
  mode?: string;
  transitSummary?: string;
  transitCost?: number | null;
  transitWalkingDistance?: number;
  transitSteps?: TransitStep[];
}

function formatDistance(meters: number, lang: string): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  const km = (meters / 1000).toFixed(1);
  return lang === "zh" ? `${km} 公里` : `${km} km`;
}

function formatDuration(seconds: number, lang: string): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) {
    return lang === "zh" ? `${mins} 分钟` : `${mins} min`;
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (lang === "zh") {
    return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
  }
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

interface Props {
  className?: string;
  tracks: DayTrack[];
  createTracksPath?: (mode: string) => void;
  createAllTracksPath?: (mode: string) => void;
  isRouting?: boolean;
  routeLegStats?: Record<string, RouteLegStat>;
  onTracksChange?: (newTracks: DayTrack[]) => void;
  onDeleteTrack?: (dayIndex: number, trackIndex: number) => void;
  onEditTrack?: (dayIndex: number, trackIndex: number) => void;
  onMoveTrackToDay?: (fromDayIndex: number, trackIndex: number, toDayIndex: number) => void;
  onOptimizeDay?: (dayIndex: number) => void;
  currentDayIndex: number;
  onDaySelect: (dayIndex: number) => void;
  activeMarkerKey?: string | null;
  onSelectMarker?: (dayIndex: number, trackIndex: number) => void;
  onHoverMarker?: (key: string | null) => void;
  hasUnsavedChanges?: boolean;
  onMarkSaved?: () => void;
  transportMode?: string;
  onTransportModeChange?: (mode: string) => void;
  currentPacket?: any;
  onPacketUpdate?: (packet: any) => void;
  packetName?: string;
  packetDescription?: string;
  onPacketNameChange?: (name: string) => void;
  onPacketDescriptionChange?: (description: string) => void;
  /** External imperative triggers so Mobile Bottom Sheet header can invoke Save / Edit Name / Publish */
  externalActionsRef?: React.MutableRefObject<{
    save: () => void;
    openEditPlanInfo: () => void;
    openPublish: () => void;
  } | null>;
  onSavingChange?: (saving: boolean) => void;
  onOpenQuickPins?: () => void;
}

const TravelTracksWithSearchParams: React.FC<Props> = ({
  tracks,
  onTracksChange,
  onDeleteTrack,
  onEditTrack,
  onMoveTrackToDay,
  onOptimizeDay,
  currentDayIndex,
  onDaySelect,
  createTracksPath,
  createAllTracksPath,
  isRouting = false,
  routeLegStats = {},
  activeMarkerKey = null,
  onSelectMarker,
  onHoverMarker,
  hasUnsavedChanges = false,
  onMarkSaved,
  transportMode = "driving",
  onTransportModeChange,
  currentPacket,
  onPacketUpdate,
  packetName = "My Travel Plan",
  packetDescription = "Carefully planned travel route",
  onPacketNameChange,
  onPacketDescriptionChange,
  externalActionsRef,
  onSavingChange,
  onOpenQuickPins,
}) => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [editingDay, setEditingDay] = useState<number | null>(null);
  const [dayTitle, setDayTitle] = useState("");
  const [dayDescription, setDayDescription] = useState("");
  const [isEditingPacket, setIsEditingPacket] = useState(false);
  const [tempPacketName, setTempPacketName] = useState(packetName);
  const [tempPacketDescription, setTempPacketDescription] = useState(packetDescription);
  const [isSaving, setIsSaving] = useState(false);
  const [dayPendingDelete, setDayPendingDelete] = useState<number | null>(null);
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<string, boolean>>({});

  // Direct Marketplace Publish & Pricing Dialog state
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishIsPublic, setPublishIsPublic] = useState(false);
  const [publishPricingMode, setPublishPricingMode] = useState<"free" | "paid">("free");
  const [publishPrice, setPublishPrice] = useState("9.9");
  const [publishDesc, setPublishDesc] = useState("");
  const [publishCover, setPublishCover] = useState("");
  const [publishLoading, setPublishLoading] = useState(false);

  useEffect(() => {
    onSavingChange?.(isSaving);
  }, [isSaving, onSavingChange]);
  const { getAccessTokenSilently } = useAuth0();
  const router = useRouter();

  const safeDayIndex = Math.min(Math.max(0, currentDayIndex), Math.max(0, tracks.length - 1));
  const currentDay = tracks[safeDayIndex];
  const dayColor = DAY_COLORS[safeDayIndex % DAY_COLORS.length];

  useEffect(() => {
    setTempPacketName(packetName);
    setTempPacketDescription(packetDescription);
  }, [packetName, packetDescription]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = Number(String(active.id).replace("stop-", ""));
    const newIndex = Number(String(over.id).replace("stop-", ""));
    if (Number.isNaN(oldIndex) || Number.isNaN(newIndex)) return;

    const newTracks = _.cloneDeep(tracks);
    if (!newTracks[safeDayIndex] || !Array.isArray(newTracks[safeDayIndex].markers)) {
      return;
    }

    const currentDayTracks = newTracks[safeDayIndex].markers;
    const [movedItem] = currentDayTracks.splice(oldIndex, 1);
    currentDayTracks.splice(newIndex, 0, movedItem);

    onTracksChange?.(newTracks);
  };

  const addNewDay = () => {
    const dayNum = tracks.length + 1;
    const newDay: DayTrack = {
      day: `Day ${dayNum}`,
      dayText: language === "zh" ? `第${dayNum}天` : `Day ${dayNum}`,
      description: "",
      markers: [],
    };
    const nextTracks = [...tracks, newDay];
    onTracksChange?.(nextTracks);
    onDaySelect(nextTracks.length - 1);
  };

  // Convert frontend tracks to backend payload — match IDs by actual record ID, never by array index!
  const mapToBackendFormat = (tracksData: DayTrack[], isUpdate: boolean = false) => {
    if (isUpdate && currentPacket) {
      return {
        name: packetName || currentPacket.name || "My Travel Plan",
        description:
          packetDescription ||
          currentPacket.description ||
          "Carefully planned travel route",
        cost: currentPacket.cost || "0.00",
        currencyCode: currentPacket.currencyCode || "CNY",
        itineraryDays: tracksData.map((track, index) => ({
          ...(track.id ? { id: track.id } : {}),
          day: track.day || `Day ${index + 1}`,
          dayText: track.dayText || track.day || `Day ${index + 1}`,
          name: track.dayText || track.day || `Day ${index + 1}`,
          description: track.description || "",
          dayNumber: String(index + 1),
          sortOrder: index,
          markers:
            track.markers?.map((marker, markerIndex) => {
              const rawId = marker.id ? String(marker.id) : "";
              const isPersistedId =
                rawId && !rawId.startsWith("quick-") && !rawId.startsWith("pin-");
              return {
                ...(isPersistedId ? { id: rawId } : {}),
                type: marker.type,
                location: {
                  lng: String(marker.location.lng),
                  lat: String(marker.location.lat),
                },
                title: marker.title,
                description: marker.description || "",
                sortOrder: markerIndex,
              };
            }) || [],
        })),
      };
    }

    return {
      name: packetName || "My Travel Plan",
      description: packetDescription || "Carefully planned travel route",
      cost: "0.00",
      currencyCode: "CNY",
      itineraryDays: tracksData.map((track, index) => ({
        day: track.day || `Day ${index + 1}`,
        dayText: track.dayText || track.day || `Day ${index + 1}`,
        description: track.description || "",
        sortOrder: index,
        markers:
          track.markers?.map((marker, markerIndex) => ({
            type: marker.type,
            location: {
              lng: String(marker.location.lng),
              lat: String(marker.location.lat),
            },
            title: marker.title,
            description: marker.description || "",
            sortOrder: markerIndex,
          })) || [],
      })),
    };
  };

  const saveAllItinerary = async (opts?: { silent?: boolean }): Promise<any | null> => {
    if (isSaving) return null;

    if (!Array.isArray(tracks) || tracks.length === 0) {
      toast.error(language === "zh" ? "请先添加至少一个行程点再保存" : "Add at least one stop before saving");
      return null;
    }

    const hasValidMarkers = tracks.some(
      (track) => track && Array.isArray(track.markers) && track.markers.length > 0
    );

    if (!hasValidMarkers) {
      toast.error(language === "zh" ? "请先在地图上添加至少一个地点" : "Please add at least one stop on the map");
      return null;
    }

    setIsSaving(true);
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently();
        useAuthStore.getState().setToken(token);
      }

      const isUpdate = !!currentPacket?.id;
      const payload = mapToBackendFormat(tracks, isUpdate);

      if (isUpdate) {
        await http.put(`/api/packets/${currentPacket.id}`, payload);
        let latestPacket = currentPacket;
        try {
          const refreshed = (await http.get(`/api/packets/${currentPacket.id}`)) as any;
          if (refreshed?.data) {
            latestPacket = refreshed.data;
            onPacketUpdate?.(refreshed.data);
          }
        } catch {
          // non-fatal
        }
        onMarkSaved?.();
        if (!opts?.silent) toast.success(t.updateSuccess);
        return latestPacket;
      } else {
        const response = (await http.post("/api/packets", payload)) as any;

        if (response?.data?.id) {
          const newPacketId = response.data.id;
          let latestPacket = response.data;
          try {
            const fullPacketResponse = (await http.get(`/api/packets/${newPacketId}`)) as any;
            latestPacket = fullPacketResponse?.data || response.data;
            onPacketUpdate?.(latestPacket);
          } catch {
            onPacketUpdate?.(response.data);
          }
          const newUrl = `${window.location.pathname}?packetId=${newPacketId}`;
          router.replace(newUrl);
          onMarkSaved?.();
          if (!opts?.silent) toast.success(t.createSuccess);
          return latestPacket;
        }
        return null;
      }
    } catch (error) {
      console.error("Error saving itinerary:", error);
      if (error instanceof Error) {
        if (error.message.includes("Network error")) {
          toast.error(t.networkError);
        } else if (error.message.includes("401")) {
          toast.error(t.authenticationFailed);
        } else {
          toast.error(t.errorSaving);
        }
      } else {
        toast.error(t.errorSaving);
      }
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenPublishDialog = async () => {
    let targetPacket = currentPacket;
    if (!targetPacket?.id || hasUnsavedChanges) {
      const saved = await saveAllItinerary({ silent: true });
      if (!saved?.id) return;
      targetPacket = saved;
    }
    const existingPrice = parseFloat(targetPacket.cost || "0") || 0;
    setPublishIsPublic(Boolean(targetPacket.isPublic));
    setPublishPricingMode(existingPrice > 0 ? "paid" : "free");
    setPublishPrice(existingPrice > 0 ? String(existingPrice) : "9.9");
    setPublishDesc(targetPacket.description || packetDescription || "");
    setPublishCover(targetPacket.coverImgUrl || "");
    setShowPublishModal(true);
  };

  const handleConfirmPublish = async () => {
    if (!currentPacket?.id) return;
    const finalCost =
      publishPricingMode === "paid"
        ? Math.max(0.5, parseFloat(publishPrice || "0") || 9.9).toFixed(2)
        : "0.00";
    setPublishLoading(true);
    try {
      let token = useAuthStore.getState().token;
      if (!token) {
        token = await getAccessTokenSilently();
        useAuthStore.getState().setToken(token);
      }
      await http.patch(`/api/packets/${currentPacket.id}/publish`, {
        isPublic: publishIsPublic,
        cost: finalCost,
        currencyCode: "CNY",
        description: publishDesc,
        coverImgUrl: publishCover.trim() || "",
      });
      const updated = {
        ...currentPacket,
        isPublic: publishIsPublic,
        cost: finalCost,
        description: publishDesc,
        coverImgUrl: publishCover.trim() || undefined,
      };
      onPacketUpdate?.(updated);
      if (publishDesc) onPacketDescriptionChange?.(publishDesc);
      setShowPublishModal(false);
      toast.success(
        publishIsPublic
          ? language === "zh"
            ? "已发布上架到「攻略市场」！🎉"
            : "Published to Marketplace! 🎉"
          : language === "zh"
          ? "已从攻略市场下架"
          : "Unpublished from Marketplace"
      );
    } catch (err) {
      console.error("Failed to publish packet:", err);
      toast.error(language === "zh" ? "上架设置保存失败，请重试" : "Failed to update listing");
    } finally {
      setPublishLoading(false);
    }
  };

  // Latest handler refs so mobile header buttons & Cmd+S always read fresh state (zero stale closures!)
  const saveRef = useRef(saveAllItinerary);
  saveRef.current = saveAllItinerary;

  const openPublishRef = useRef(handleOpenPublishDialog);
  openPublishRef.current = handleOpenPublishDialog;

  const openEditPlanInfoRef = useRef(() => {
    setTempPacketName(packetName);
    setTempPacketDescription(packetDescription);
    setIsEditingPacket(true);
  });
  openEditPlanInfoRef.current = () => {
    setTempPacketName(packetName);
    setTempPacketDescription(packetDescription);
    setIsEditingPacket(true);
  };

  if (externalActionsRef) {
    externalActionsRef.current = {
      save: () => {
        saveRef.current();
      },
      openEditPlanInfo: () => {
        openEditPlanInfoRef.current();
      },
      openPublish: () => {
        openPublishRef.current();
      },
    };
  }

  // Cmd/Ctrl + S keyboard shortcut to save itinerary (bound once via ref)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const startEditingDay = (dayIndex: number) => {
    setEditingDay(dayIndex);
    setDayTitle(tracks[dayIndex]?.dayText || "");
    setDayDescription(tracks[dayIndex]?.description || "");
  };

  const saveDayEdit = () => {
    if (editingDay === null) return;
    const newTracks = _.cloneDeep(tracks);
    newTracks[editingDay].dayText = dayTitle.trim() || newTracks[editingDay].dayText;
    newTracks[editingDay].description = dayDescription;
    onTracksChange?.(newTracks);
    setEditingDay(null);
  };

  const confirmDeleteDay = () => {
    if (dayPendingDelete === null) return;
    const idx = dayPendingDelete;
    const newTracks = _.cloneDeep(tracks);
    newTracks.splice(idx, 1);
    onTracksChange?.(newTracks);
    if (safeDayIndex >= newTracks.length) {
      onDaySelect(Math.max(0, newTracks.length - 1));
    } else if (safeDayIndex === idx) {
      onDaySelect(Math.max(0, idx - 1));
    }
    setDayPendingDelete(null);
    toast.info(language === "zh" ? "已删除该天行程" : "Day removed");
  };

  const handleSavePacketEdit = () => {
    onPacketNameChange?.(tempPacketName.trim() || packetName);
    onPacketDescriptionChange?.(tempPacketDescription);
    setIsEditingPacket(false);
  };

  const handleCancelPacketEdit = () => {
    setTempPacketName(packetName);
    setTempPacketDescription(packetDescription);
    setIsEditingPacket(false);
  };

  // Compute daily totals from routeLegStats
  const markersCount = currentDay?.markers?.length || 0;
  let dayTotalDistance = 0;
  let dayTotalDuration = 0;
  let hasDayRouteStats = false;
  for (let i = 0; i < Math.max(0, markersCount - 1); i++) {
    const stat = routeLegStats[`${safeDayIndex}-${i}`];
    if (stat) {
      dayTotalDistance += stat.distance;
      dayTotalDuration += stat.duration;
      hasDayRouteStats = true;
    }
  }

  const isListedPublic = Boolean(currentPacket?.isPublic);
  const listedPrice = parseFloat(currentPacket?.cost || "0") || 0;

  return (
    <div className="w-full md:w-[400px] h-full flex flex-col bg-white border-r border-gray-200">
      {/* Desktop-Only Header (Compact text-sized title + compact Save & Publish buttons on one clean row) */}
      <div className="hidden md:flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              setTempPacketName(packetName);
              setTempPacketDescription(packetDescription);
              setIsEditingPacket(true);
            }}
            className="group inline-flex items-center gap-1.5 max-w-full text-left rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-purple-50 transition"
            title={t.editPlanName}
          >
            <h2 className="text-base font-bold text-gray-900 truncate group-hover:text-purple-700 transition-colors">
              {packetName}
            </h2>
            <Pencil className="h-3.5 w-3.5 text-purple-500 opacity-75 group-hover:opacity-100 flex-shrink-0" />
            {hasUnsavedChanges && (
              <span className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0" title="Unsaved" />
            )}
          </button>
          <p className="text-xs text-gray-500 truncate mt-0.5">{packetDescription}</p>
        </div>

        {/* Compact Content-Sized Save + Publish Buttons */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <Button
            variant="default"
            size="sm"
            disabled={isSaving}
            onClick={() => saveAllItinerary()}
            className="h-8 px-3 rounded-lg bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white text-xs font-semibold shadow-sm border-0 flex items-center gap-1"
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{isSaving ? (language === "zh" ? "保存中" : "Saving") : t.save}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSaving || publishLoading}
            onClick={handleOpenPublishDialog}
            className={cn(
              "h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all",
              isListedPublic
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                : "border-purple-200 text-purple-700 hover:bg-purple-50"
            )}
          >
            <Store className="h-3.5 w-3.5" />
            <span>
              {isListedPublic
                ? listedPrice > 0
                  ? `¥${listedPrice}`
                  : language === "zh"
                  ? "已上架"
                  : "Live"
                : language === "zh"
                ? "发布"
                : "Publish"}
            </span>
          </Button>
        </div>
      </div>

      {/* Compact Single-Row Horizontal Day Pills + "+ 新一天" (Clean on both Mobile & Desktop!) */}
      <div className="px-3 py-2 border-b border-gray-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
        {Array.isArray(tracks) &&
          tracks.map((dayTrack, idx) => {
            const active = idx === safeDayIndex;
            const c = DAY_COLORS[idx % DAY_COLORS.length];
            const stopCount = dayTrack.markers?.length || 0;
            return (
              <button
                key={dayTrack.id || idx}
                type="button"
                onClick={() => onDaySelect(idx)}
                style={active ? { backgroundColor: c } : undefined}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0",
                  active
                    ? "text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200/80"
                )}
              >
                <span>{language === "zh" ? `第${idx + 1}天` : `Day ${idx + 1}`}</span>
                <span
                  className={cn(
                    "text-[10px] px-1.5 rounded-full",
                    active ? "bg-white/25 text-white" : "bg-white text-gray-500"
                  )}
                >
                  {stopCount}
                </span>
              </button>
            );
          })}

        <button
          type="button"
          onClick={addNewDay}
          className="px-2.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border border-dashed border-purple-300 text-purple-600 hover:bg-purple-50 transition-all flex items-center gap-1 flex-shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{language === "zh" ? "新一天" : "Add Day"}</span>
        </button>
      </div>

      {/* Scrollable Day Content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {currentDay && (
          <div className="flex-1 overflow-y-auto">
            {/* Current Day Info */}
            <div className="p-3 md:p-4 border-b border-gray-100 bg-gray-50/50">
              {editingDay === safeDayIndex ? (
                <div className="space-y-2">
                  <Input
                    value={dayTitle}
                    onChange={(e) => setDayTitle(e.target.value)}
                    placeholder={t.planName}
                  />
                  <Textarea
                    value={dayDescription}
                    onChange={(e) => setDayDescription(e.target.value)}
                    placeholder={t.planDescription}
                    rows={2}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={saveDayEdit}
                      className="flex-1 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
                    >
                      {t.save}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingDay(null)}
                      className="flex-1 rounded-xl"
                    >
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: dayColor }}
                      />
                      <h3 className="text-base font-semibold text-gray-900 truncate">
                        {currentDay.dayText}
                      </h3>
                    </div>
                    <div className="flex gap-0.5 flex-shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => startEditingDay(safeDayIndex)}
                        className="w-8 h-8 rounded-lg text-gray-400 hover:text-purple-600 hover:bg-purple-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {tracks.length > 1 && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setDayPendingDelete(safeDayIndex)}
                          className="w-8 h-8 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {currentDay.description && (
                    <p className="text-xs text-gray-600 mt-1.5 leading-relaxed">
                      {currentDay.description}
                    </p>
                  )}

                  {/* Daily Route Summary Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600">
                      <MapIcon className="w-3 h-3 text-purple-500" />
                      {language === "zh" ? `${markersCount} 个地点` : `${markersCount} stops`}
                    </span>
                    {hasDayRouteStats && (
                      <>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600">
                          <Route className="w-3 h-3 text-sky-500" />
                          {formatDistance(dayTotalDistance, language)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600">
                          <Clock className="w-3 h-3 text-emerald-500" />
                          {formatDuration(dayTotalDuration, language)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Unified Route Toolbar (no duplicate!) */}
            <div className="p-3 md:p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <Select
                  value={transportMode}
                  onValueChange={(v) => onTransportModeChange?.(v)}
                >
                  <SelectTrigger className="w-[105px] h-9 rounded-xl text-xs">
                    <SelectValue placeholder={t.transportMode} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="driving">{t.driving}</SelectItem>
                    <SelectItem value="walking">{t.walking}</SelectItem>
                    <SelectItem value="cycling">{t.cycling}</SelectItem>
                    <SelectItem value="transit">{t.transit}</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isRouting}
                  onClick={() => createTracksPath?.(transportMode)}
                  className="flex-1 h-9 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-purple-50 hover:text-purple-700 hover:border-purple-300"
                >
                  {isRouting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Navigation className="h-3.5 w-3.5 text-purple-500" />
                  )}
                  <span className="truncate">
                    {language === "zh" ? "生成路线" : "Route"}
                  </span>
                </Button>
                {markersCount >= 3 && onOptimizeDay && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isRouting}
                    onClick={() => onOptimizeDay(safeDayIndex)}
                    className="h-9 px-2.5 rounded-xl text-xs font-medium text-amber-700 border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 flex items-center gap-1"
                    title={language === "zh" ? "按地理距离智能优化当天游览顺序" : "Optimize stop order to minimize backtracking"}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    <span>{language === "zh" ? "优化" : "Opt"}</span>
                  </Button>
                )}
                {tracks.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isRouting}
                    onClick={() => createAllTracksPath?.(transportMode)}
                    className="h-9 px-2 rounded-xl text-xs font-medium text-gray-600 hover:bg-purple-50 hover:text-purple-700"
                    title={t.generateAllRoutes}
                  >
                    {language === "zh" ? "全部" : "All"}
                  </Button>
                )}
              </div>

              {/* Stops List with Timeline Connectors */}
              {Array.isArray(currentDay.markers) && currentDay.markers.length > 0 ? (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={currentDay.markers.map((_, index) => `stop-${index}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-1">
                      {currentDay.markers.map((track, index) => {
                        const legStat = routeLegStats[`${safeDayIndex}-${index}`];
                        const key = `${safeDayIndex}-${index}`;
                        return (
                          <div key={`stop-${index}`}>
                            <SortableTrack
                              id={`stop-${index}`}
                              step={index}
                              dayColor={dayColor}
                              isActive={activeMarkerKey === key}
                              dayLabels={tracks.map((d) => d.dayText)}
                              currentDayIndex={safeDayIndex}
                              track={track}
                              onDelete={() => onDeleteTrack?.(safeDayIndex, index)}
                              onEdit={() => onEditTrack?.(safeDayIndex, index)}
                              onMoveToDay={(toDayIdx) =>
                                onMoveTrackToDay?.(safeDayIndex, index, toDayIdx)
                              }
                              onSelect={() => onSelectMarker?.(safeDayIndex, index)}
                              onHover={(hovering) => onHoverMarker?.(hovering ? key : null)}
                            />
                            {/* Per-leg travel time, distance & expandable transit plan */}
                            {index < currentDay.markers.length - 1 && (
                              <div className="pl-10 py-1">
                                <div className="flex items-start gap-2">
                                  <div className="w-0.5 self-stretch min-h-[20px] bg-purple-200 rounded-full mt-0.5" />
                                  {legStat ? (
                                    <div className="flex-1 min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (legStat.transitSteps && legStat.transitSteps.length > 0) {
                                            setExpandedTransitLegs((prev) => ({
                                              ...prev,
                                              [key]: !prev[key],
                                            }));
                                          }
                                        }}
                                        className={`inline-flex flex-wrap items-center gap-1.5 text-[11px] text-gray-600 bg-gray-50 border border-gray-200/80 rounded-xl px-2.5 py-1 text-left transition ${
                                          legStat.transitSteps?.length
                                            ? "hover:bg-purple-50 hover:border-purple-200 cursor-pointer"
                                            : "cursor-default"
                                        }`}
                                      >
                                        <span>
                                          {legStat.mode === "transit"
                                            ? "🚌"
                                            : transportMode === "walking"
                                            ? "🚶"
                                            : transportMode === "cycling"
                                            ? "🚲"
                                            : "🚗"}
                                        </span>
                                        {legStat.transitSummary && (
                                          <span className="font-semibold text-purple-700">
                                            {legStat.transitSummary}
                                          </span>
                                        )}
                                        <span className="font-medium text-gray-800">
                                          {formatDuration(legStat.duration, language)}
                                        </span>
                                        <span className="text-gray-300">·</span>
                                        <span>{formatDistance(legStat.distance, language)}</span>
                                        {legStat.transitCost ? (
                                          <>
                                            <span className="text-gray-300">·</span>
                                            <span className="font-semibold text-amber-600">
                                              ¥{legStat.transitCost}
                                            </span>
                                          </>
                                        ) : null}
                                        {legStat.transitSteps && legStat.transitSteps.length > 0 && (
                                          <span className="text-[10px] text-purple-500 ml-0.5">
                                            {expandedTransitLegs[key]
                                              ? language === "zh"
                                                ? "收起"
                                                : "Hide"
                                              : language === "zh"
                                              ? "详情 ▾"
                                              : "Details ▾"}
                                          </span>
                                        )}
                                      </button>

                                      {expandedTransitLegs[key] &&
                                        legStat.transitSteps &&
                                        legStat.transitSteps.length > 0 && (
                                          <div className="mt-1.5 p-2.5 rounded-xl bg-purple-50/70 border border-purple-100 space-y-1.5 text-[11px] text-gray-700">
                                            {legStat.transitSteps.map((st, sIdx) => (
                                              <div key={sIdx} className="flex items-start gap-1.5">
                                                <span className="flex-shrink-0">
                                                  {st.type === "subway"
                                                    ? "🚇"
                                                    : st.type === "bus"
                                                    ? "🚌"
                                                    : st.type === "railway"
                                                    ? "🚄"
                                                    : "🚶"}
                                                </span>
                                                <span className="leading-snug">{st.text}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-gray-300">↓</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              ) : (
                <div className="rounded-2xl border border-dashed border-purple-200 bg-purple-50/40 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-purple-900">
                    <Sparkles className="w-4 h-4 text-purple-600 flex-shrink-0" />
                    <span>
                      {language === "zh" ? "还没有添加地点 · 4 种方式轻松开始：" : "No stops yet · 4 ways to start:"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] text-gray-600">
                    <div className="flex items-center gap-2 bg-white/90 rounded-xl px-2.5 py-1.5 border border-purple-100/80">
                      <span className="font-bold text-purple-600">1</span>
                      <span>
                        {language === "zh"
                          ? "在地图顶部「搜索框」输入景点或餐厅直接添加"
                          : "Search any place in the top search bar"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-white/90 rounded-xl px-2.5 py-1.5 border border-purple-100/80">
                      <span className="font-bold text-purple-600">2</span>
                      <span>
                        {language === "zh"
                          ? "点地图右上角「+」选分类图标 → 再点击地图任意位置落点（或长按地图）"
                          : "Tap '+' top-right → pick icon → tap map to place"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenQuickPins?.()}
                      className="w-full text-left flex items-center gap-2 bg-white/90 hover:bg-purple-100/70 rounded-xl px-2.5 py-1.5 border border-purple-200/80 transition cursor-pointer"
                    >
                      <span className="font-bold text-purple-600">3</span>
                      <span className="flex-1">
                        {language === "zh"
                          ? "点这里或地图「快捷标记」按 GPS 记录 / 一键导入收藏点"
                          : "Tap here or 'Quick Pins' to capture GPS / import saved spots"}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 bg-white/90 rounded-xl px-2.5 py-1.5 border border-purple-100/80">
                      <span className="font-bold text-purple-600">4</span>
                      <span>
                        {language === "zh"
                          ? "点右下角「✨ AI」输入目的地或上传截图，自动生成整套路线"
                          : "Tap the '✨ AI' button bottom-right to auto-plan"}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Packet Edit Dialog */}
      <Dialog open={isEditingPacket} onOpenChange={setIsEditingPacket}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{t.editTravelPlan}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <label htmlFor="packet-name" className="text-sm font-medium">
                {t.planName}
              </label>
              <Input
                id="packet-name"
                value={tempPacketName}
                onChange={(e) => setTempPacketName(e.target.value)}
                placeholder={t.enterTravelPlanName}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="packet-description" className="text-sm font-medium">
                {t.planDescription}
              </label>
              <Textarea
                id="packet-description"
                value={tempPacketDescription}
                onChange={(e) => setTempPacketDescription(e.target.value)}
                placeholder={t.enterTravelPlanDescription}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCancelPacketEdit}>
              {t.cancel}
            </Button>
            <Button
              onClick={handleSavePacketEdit}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
            >
              {t.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Day Confirmation Dialog */}
      <Dialog open={dayPendingDelete !== null} onOpenChange={(open) => !open && setDayPendingDelete(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>
              {language === "zh" ? "确认删除该天行程？" : "Delete this day?"}
            </DialogTitle>
            <DialogDescription>
              {dayPendingDelete !== null && tracks[dayPendingDelete]
                ? language === "zh"
                  ? `将删除「${tracks[dayPendingDelete].dayText}」及其包含的 ${tracks[dayPendingDelete].markers?.length || 0} 个地点。`
                  : `This will remove "${tracks[dayPendingDelete].dayText}" and its ${tracks[dayPendingDelete].markers?.length || 0} stop(s).`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDayPendingDelete(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDeleteDay}
              className="bg-red-500 hover:bg-red-600 text-white"
            >
              {t.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Marketplace Publish & Pricing Dialog (directly inside Editor!) */}
      <Dialog open={showPublishModal} onOpenChange={setShowPublishModal}>
        <DialogContent className="sm:max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
              <Store className="w-5 h-5 text-emerald-600" />
              {language === "zh" ? "上架到攻略市场 & 定价售卖" : "Publish & Price Guide"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Public Switch */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-gray-50 border border-gray-100 p-3.5">
              <div>
                <div className="text-sm font-bold text-gray-900">
                  {language === "zh" ? "公开上架到攻略市场" : "List publicly in Marketplace"}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {language === "zh"
                    ? "开启后所有用户都能在「攻略市场」浏览与搜索该攻略"
                    : "Allow travelers to discover this guide in Marketplace"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={publishIsPublic}
                onClick={() => setPublishIsPublic((v) => !v)}
                className={cn(
                  "relative inline-flex h-7 w-12 flex-shrink-0 rounded-full transition-colors duration-200",
                  publishIsPublic ? "bg-emerald-500" : "bg-gray-300"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 mt-1",
                    publishIsPublic ? "translate-x-6" : "translate-x-1"
                  )}
                />
              </button>
            </div>

            {/* Free vs Paid Mode */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-gray-700">
                {language === "zh" ? "售卖模式" : "Pricing Mode"}
              </Label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPublishPricingMode("free")}
                  className={cn(
                    "p-3 rounded-2xl border-2 text-left transition-all",
                    publishPricingMode === "free"
                      ? "border-purple-500 bg-purple-50/50"
                      : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <div className="text-xs font-bold text-gray-900">
                    {language === "zh" ? "免费共享" : "Free Guide"}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5">
                    {language === "zh" ? "全部站点免费开放与克隆" : "All pins open for free"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPublishPricingMode("paid")}
                  className={cn(
                    "p-3 rounded-2xl border-2 text-left transition-all",
                    publishPricingMode === "paid"
                      ? "border-purple-500 bg-purple-50/50"
                      : "border-gray-100 hover:border-gray-200"
                  )}
                >
                  <div className="text-xs font-bold text-gray-900">
                    {language === "zh" ? "付费精品攻略" : "Paid Guide"}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5">
                    {language === "zh" ? "全图模糊锁定，支付或兑换码解锁" : "Full map locked until paid"}
                  </div>
                </button>
              </div>
            </div>

            {publishPricingMode === "paid" && (
              <div className="space-y-2">
                <Label className="text-xs font-bold text-gray-700">
                  {language === "zh" ? "定价（人民币 ¥）" : "Price (CNY ¥)"}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={publishPrice}
                    onChange={(e) => setPublishPrice(e.target.value)}
                    className="w-28 h-9 rounded-xl text-sm font-bold"
                  />
                  {["9.9", "19.9", "29.9"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPublishPrice(preset)}
                      className={cn(
                        "px-2.5 py-1.5 rounded-xl text-xs font-bold border transition",
                        publishPrice === preset
                          ? "border-purple-500 bg-purple-50 text-purple-700"
                          : "border-gray-200 text-gray-600 hover:border-purple-200"
                      )}
                    >
                      ¥{preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-gray-700">
                {language === "zh" ? "市场推荐语（吸引买家点击）" : "Marketplace Summary"}
              </Label>
              <Textarea
                rows={2}
                value={publishDesc}
                onChange={(e) => setPublishDesc(e.target.value)}
                placeholder={
                  language === "zh"
                    ? "用一两句话介绍这份攻略的独家亮点、适合人群…"
                    : "Highlight why travelers will love this guide…"
                }
                className="rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-gray-700">
                {language === "zh"
                  ? "自定义封面图 URL（留空则自动用地图封面）"
                  : "Custom Cover URL (optional)"}
              </Label>
              <Input
                value={publishCover}
                onChange={(e) => setPublishCover(e.target.value)}
                placeholder="https://..."
                className="rounded-xl h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPublishModal(false)}
              disabled={publishLoading}
              className="rounded-xl"
            >
              {t.cancel}
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPublish}
              disabled={publishLoading}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {publishLoading ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
              ) : (
                <Check className="w-4 h-4 mr-1.5" />
              )}
              {publishIsPublic
                ? language === "zh"
                  ? "确认上架"
                  : "Confirm Publish"
                : language === "zh"
                ? "保存设置"
                : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const TravelTracksLoading: React.FC = () => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  return (
    <div className="w-full md:w-[400px] h-full flex items-center justify-center bg-white border-r border-gray-200">
      <div className="text-center">
        <div className="relative inline-flex mx-auto mb-2">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-lg opacity-50 animate-pulse"></div>
          <div className="relative animate-spin rounded-full h-8 w-8 border-4 border-purple-200 border-t-purple-600"></div>
        </div>
        <p className="text-sm text-gray-600">{t.loading}</p>
      </div>
    </div>
  );
};

const TravelTracks: React.FC<Props> = (props) => {
  return (
    <Suspense fallback={<TravelTracksLoading />}>
      <TravelTracksWithSearchParams {...props} />
    </Suspense>
  );
};

export default TravelTracks;
