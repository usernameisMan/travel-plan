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
} from "lucide-react";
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
            track.markers?.map((marker, markerIndex) => ({
              ...(marker.id ? { id: marker.id } : {}),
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
        markers:
          track.markers?.map((marker) => ({
            type: marker.type,
            location: {
              lng: String(marker.location.lng),
              lat: String(marker.location.lat),
            },
            title: marker.title,
            description: marker.description || "",
          })) || [],
      })),
    };
  };

  const saveAllItinerary = async () => {
    if (isSaving) return;

    if (!Array.isArray(tracks) || tracks.length === 0) {
      toast.error(language === "zh" ? "请先添加至少一个行程点再保存" : "Add at least one stop before saving");
      return;
    }

    const hasValidMarkers = tracks.some(
      (track) => track && Array.isArray(track.markers) && track.markers.length > 0
    );

    if (!hasValidMarkers) {
      toast.error(language === "zh" ? "请先在地图上添加至少一个地点" : "Please add at least one stop on the map");
      return;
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
        // Refresh full packet so newly created day/marker IDs stay synced
        try {
          const refreshed = (await http.get(`/api/packets/${currentPacket.id}`)) as any;
          if (refreshed?.data) {
            onPacketUpdate?.(refreshed.data);
          }
        } catch {
          // non-fatal
        }
        onMarkSaved?.();
        toast.success(t.updateSuccess);
      } else {
        const response = (await http.post("/api/packets", payload)) as any;

        if (response?.data?.id) {
          const newPacketId = response.data.id;
          try {
            const fullPacketResponse = (await http.get(`/api/packets/${newPacketId}`)) as any;
            onPacketUpdate?.(fullPacketResponse?.data || response.data);
          } catch {
            onPacketUpdate?.(response.data);
          }
          const newUrl = `${window.location.pathname}?packetId=${newPacketId}`;
          router.replace(newUrl);
        }
        onMarkSaved?.();
        toast.success(t.createSuccess);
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
    } finally {
      setIsSaving(false);
    }
  };

  // Cmd/Ctrl + S keyboard shortcut to save itinerary (bound once via ref)
  const saveRef = useRef(saveAllItinerary);
  saveRef.current = saveAllItinerary;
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

  return (
    <div className="w-full md:w-[400px] h-full flex flex-col bg-white border-r border-gray-200">
      {/* Header */}
      <div className="p-3 md:p-4 border-b border-gray-200 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-gray-900 truncate">{packetName}</h2>
              {hasUnsavedChanges && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 flex-shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {language === "zh" ? "未保存" : "Unsaved"}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 truncate mt-0.5">
              {packetDescription}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setTempPacketName(packetName);
              setTempPacketDescription(packetDescription);
              setIsEditingPacket(true);
            }}
            className="w-8 h-8 rounded-lg text-gray-400 hover:text-purple-600 hover:bg-purple-50 flex-shrink-0"
            title={t.editPlanName}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>

        {/* Save + Add Day Row */}
        <div className="flex gap-2">
          <Button
            variant="default"
            size="default"
            disabled={isSaving}
            onClick={saveAllItinerary}
            className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white flex-1 min-h-[40px] rounded-xl transition-all duration-200 active:scale-95 shadow-md shadow-purple-500/20 border-0"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span className="truncate text-sm font-semibold">
              {isSaving ? (language === "zh" ? "保存中…" : "Saving…") : t.save}
            </span>
          </Button>
          <Button
            variant="outline"
            size="default"
            onClick={addNewDay}
            className="flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border-dashed border-purple-300 text-purple-600 hover:bg-purple-50 hover:border-purple-400 transition-all duration-200 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span className="text-sm">{t.addNewDay}</span>
          </Button>
        </div>

        {/* Day Selector Bar */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => onDaySelect(Math.max(0, safeDayIndex - 1))}
            disabled={safeDayIndex === 0}
            className="flex-shrink-0 w-9 h-9 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-30 flex items-center justify-center transition-all duration-200 active:scale-95"
          >
            <svg className="w-4 h-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <Select
            value={String(safeDayIndex)}
            onValueChange={(v) => onDaySelect(Number(v))}
          >
            <SelectTrigger
              className="flex-1 min-h-[38px] rounded-xl text-white border-0 font-medium shadow-sm [&>svg]:text-white focus:ring-purple-300"
              style={{
                background: `linear-gradient(135deg, ${dayColor}, #EC4899)`,
              }}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.isArray(tracks) &&
                tracks.map((dayTrack, index) => (
                  <SelectItem key={index} value={String(index)}>
                    {dayTrack.dayText} ({dayTrack.markers?.length || 0})
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          <button
            onClick={() => onDaySelect(Math.min(tracks.length - 1, safeDayIndex + 1))}
            disabled={safeDayIndex >= tracks.length - 1}
            className="flex-shrink-0 w-9 h-9 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-30 flex items-center justify-center transition-all duration-200 active:scale-95"
          >
            <svg className="w-4 h-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>

          <span className="flex-shrink-0 text-xs text-gray-400 font-semibold tabular-nums">
            {safeDayIndex + 1}/{tracks.length}
          </span>
        </div>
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
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-100 to-pink-100 flex items-center justify-center mb-3 shadow-sm">
                    <MapIcon className="h-7 w-7 text-purple-400" />
                  </div>
                  <p className="font-medium text-gray-700 text-sm">{t.noTracksAvailable}</p>
                  <p className="text-xs text-gray-400 mt-1 max-w-[240px]">
                    {language === "zh"
                      ? "在地图顶部搜索地点、点击右上角「添加地点」，或让右下角 AI 助手帮你规划"
                      : t.tapToAddMarker}
                  </p>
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
