"use client";

import { useState, Suspense, useEffect, useRef } from "react";
import { DayTrack } from "./Track";
import { Button } from "../ui/button";
import { cloneDeep } from "@/lib/cloneDeep";
import { DAY_COLORS } from "@/lib/dayColors";
import { plural } from "@/lib/plural";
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
  Share2,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
} from "lucide-react";
import Link from "next/link";
import { Label } from "../ui/label";
import { cn } from "@/lib/utils";
import { TravelModeIcon } from "@/components/TravelModeIcon";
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
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { SortableTrack } from "./SortableTrack";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useAuth0 } from "@auth0/auth0-react";
import { useRouter } from "next/navigation";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { toast } from "@/components/ui/toaster";
import { ShareManagerDialog } from "@/components/ShareManagerDialog";
import { getAccessLabel, getShareMode } from "@/lib/access";

export { DAY_COLORS };

/** Keyboard focus in the journal world: a sky-deep ring */
const focusRing = "focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep";

/** Small paper tool button with an ink line (route, reorder, the route menu arrow) */
const toolButton =
  "border-[1.5px] border-ink bg-paper text-ink font-medium hover:bg-butter/[0.22] hover:translate-y-0 hover:shadow-none";

/** Quiet facts about the day (places, distance, time) */
const factChip =
  "inline-flex items-center gap-1 text-micro font-medium px-2 py-0.5 rounded-full bg-paper-warm border border-ink/15 text-ink-soft";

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
  if (meters < 1000) return lang === "zh" ? `${Math.round(meters)} 米` : `${Math.round(meters)} m`;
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
  externalActionsRef?: React.MutableRefObject<TravelTracksActions | null>;
  onSavingChange?: (saving: boolean) => void;
  onOpenQuickPins?: () => void;
}

export interface TravelTracksActions {
  /** Save, asking for a route name first when a new route has none */
  save: () => Promise<any | null>;
  /** Save without asking, for "Save and leave": nobody sees the route until it is shared, and sharing asks */
  saveForLeave: () => Promise<any | null>;
  openEditPlanInfo: () => void;
  openPublish: () => void;
}

/** Names that mean the creator has not named the route yet (the editor's own placeholder, in both languages) */
const PLACEHOLDER_ROUTE_NAMES = ["未命名路线", "Untitled route"];
const isUnnamed = (name: string | undefined | null) => {
  const trimmed = (name || "").trim();
  return !trimmed || PLACEHOLDER_ROUTE_NAMES.includes(trimmed);
};

/** "第1天" / "Day 1" style labels say nothing beyond the number shown on the pill */
const isDefaultDayLabel = (label: string | undefined) => !label || /^(第\s*\d+\s*天|day\s*\d+)$/i.test(label.trim());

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
  packetName = "",
  packetDescription = "",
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
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [tempPacketDescription, setTempPacketDescription] = useState(packetDescription);
  const [isSaving, setIsSaving] = useState(false);
  const [dayPendingDelete, setDayPendingDelete] = useState<number | null>(null);
  const [expandedTransitLegs, setExpandedTransitLegs] = useState<Record<string, boolean>>({});

  const [showAccessDialog, setShowAccessDialog] = useState(false);
  const [routeMenuOpen, setRouteMenuOpen] = useState(false);
  const routeMenuRef = useRef<HTMLDivElement>(null);

  // Asked before a first save or a share: a route name, and for sharing, that it saves first (F4/F34)
  const [preSave, setPreSave] = useState<{ reason: "save" | "share"; needName: boolean; needSave: boolean } | null>(
    null
  );
  const [preSaveName, setPreSaveName] = useState("");
  const [preSaveError, setPreSaveError] = useState("");
  const preSaveResolveRef = useRef<((packet: any | null) => void) | null>(null);

  useEffect(() => {
    if (!routeMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (!routeMenuRef.current?.contains(e.target as Node)) setRouteMenuOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => e.key === "Escape" && setRouteMenuOpen(false);
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [routeMenuOpen]);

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
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = Number(String(active.id).replace("stop-", ""));
    const newIndex = Number(String(over.id).replace("stop-", ""));
    if (Number.isNaN(oldIndex) || Number.isNaN(newIndex)) return;

    const newTracks = cloneDeep(tracks);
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
      dayText: language === "zh" ? `第 ${dayNum} 天` : `Day ${dayNum}`,
      description: "",
      markers: [],
    };
    const nextTracks = [...tracks, newDay];
    onTracksChange?.(nextTracks);
    onDaySelect(nextTracks.length - 1);
  };

  // Convert frontend tracks to backend payload — match IDs by actual record ID, never by array index!
  const mapToBackendFormat = (tracksData: DayTrack[], isUpdate: boolean = false, nameOverride?: string) => {
    const name = nameOverride ?? packetName;
    if (isUpdate && currentPacket) {
      return {
        name: (name || "").trim() || currentPacket.name || t.myTravelPlan,
        // Sent as is, so a creator can clear the summary
        description: packetDescription || "",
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
      name: (name || "").trim() || t.myTravelPlan,
      description: packetDescription || "",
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

  const hasAnyPlace = Array.isArray(tracks) && tracks.some((track) => (track?.markers?.length || 0) > 0);

  const saveAllItinerary = async (opts?: { silent?: boolean; nameOverride?: string }): Promise<any | null> => {
    if (isSaving) return null;

    if (!hasAnyPlace) {
      toast.error(language === "zh" ? "先在地图上加至少一个地点，再保存" : "Add at least one place on the map before saving");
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
      const payload = mapToBackendFormat(tracks, isUpdate, opts?.nameOverride);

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
        setLastSavedAt(new Date());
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
          setLastSavedAt(new Date());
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
        } else if (error instanceof HttpError && error.status === 401) {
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

  const askBeforeSaving = (next: { reason: "save" | "share"; needName: boolean; needSave: boolean }) =>
    new Promise<any | null>((resolve) => {
      preSaveResolveRef.current?.(null);
      preSaveResolveRef.current = resolve;
      setPreSaveName(isUnnamed(packetName) ? "" : packetName);
      setPreSaveError("");
      setPreSave(next);
    });

  const closePreSave = (result: any | null) => {
    preSaveResolveRef.current?.(result);
    preSaveResolveRef.current = null;
    setPreSave(null);
  };

  const confirmPreSave = async () => {
    if (!preSave) return;
    let nameOverride: string | undefined;
    if (preSave.needName) {
      const name = preSaveName.trim();
      if (isUnnamed(name)) {
        setPreSaveError(language === "zh" ? "给路线起个名字，读者会看到它" : "Give the route a name; readers see it");
        return;
      }
      nameOverride = name;
      onPacketNameChange?.(name);
    }
    const saved = await saveAllItinerary({ silent: preSave.reason === "share", nameOverride });
    // A failed save explains itself in a toast; the dialog stays so the creator can try again
    if (!saved) return;
    const reason = preSave.reason;
    closePreSave(saved);
    if (reason === "share") setShowAccessDialog(true);
  };

  /** Save from the Save button or Cmd+S: a new route gets a name before its first save */
  const requestSave = async (): Promise<any | null> => {
    // Already asking (e.g. Cmd+S pressed while the name dialog is open): the dialog's own button saves
    if (isSaving || preSave) return null;
    if (hasAnyPlace && !currentPacket?.id && isUnnamed(packetName)) {
      return askBeforeSaving({ reason: "save", needName: true, needSave: true });
    }
    return saveAllItinerary();
  };

  const handleOpenPublishDialog = async () => {
    // Access settings apply to the saved route, and readers see its name, so both come first
    const needSave = !currentPacket?.id || Boolean(hasUnsavedChanges);
    const needName = isUnnamed(packetName);
    if (needSave && !hasAnyPlace) {
      await saveAllItinerary();
      return;
    }
    if (needSave || needName) {
      await askBeforeSaving({ reason: "share", needName, needSave });
      return;
    }
    setShowAccessDialog(true);
  };

  // Latest handler refs so mobile header buttons & Cmd+S always read fresh state (zero stale closures!)
  const saveRef = useRef(requestSave);
  saveRef.current = requestSave;
  const saveForLeaveRef = useRef(saveAllItinerary);
  saveForLeaveRef.current = saveAllItinerary;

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
      save: () => saveRef.current(),
      saveForLeave: () => saveForLeaveRef.current(),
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
    const newTracks = cloneDeep(tracks);
    if (newTracks[editingDay]) {
      newTracks[editingDay].dayText = dayTitle.trim() || newTracks[editingDay].dayText;
      newTracks[editingDay].description = dayDescription;
      onTracksChange?.(newTracks);
    }
    setEditingDay(null);
  };

  const confirmDeleteDay = () => {
    if (dayPendingDelete === null) return;
    const idx = dayPendingDelete;
    const newTracks = cloneDeep(tracks);
    newTracks.splice(idx, 1);
    onTracksChange?.(newTracks);
    if (safeDayIndex >= newTracks.length) {
      onDaySelect(Math.max(0, newTracks.length - 1));
    } else if (safeDayIndex === idx) {
      onDaySelect(Math.max(0, idx - 1));
    }
    setDayPendingDelete(null);
    toast.info(language === "zh" ? "已删除这一天" : "Day removed");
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
  // A total that misses a leg would be wrong, so it shows only when every leg has a route
  let hasDayRouteStats = markersCount > 1;
  for (let i = 0; i < Math.max(0, markersCount - 1); i++) {
    const stat = routeLegStats[`${safeDayIndex}-${i}`];
    if (stat) {
      dayTotalDistance += stat.distance;
      dayTotalDuration += stat.duration;
    } else {
      hasDayRouteStats = false;
    }
  }

  const shareMode = getShareMode(currentPacket);

  return (
    <div className="w-full md:w-[400px] h-full flex flex-col text-ink">
      {/* Desktop-Only Header (Compact text-sized title + compact Save & Publish buttons on one clean row) */}
      <div className="hidden md:flex items-center justify-between gap-2 px-4 py-3 border-b-[1.5px] border-dashed border-ink/20">
        {/* The editor's own way out (the site navigation may be hidden here); unsaved edits are guarded */}
        <Link
          href="/packets"
          aria-label={language === "zh" ? "返回我的路线" : "Back to my routes"}
          title={language === "zh" ? "返回我的路线" : "Back to my routes"}
          className={cn(
            "tap-area -ml-2 h-9 w-9 flex-shrink-0 flex items-center justify-center rounded-card text-ink-soft hover:bg-butter/[0.22] hover:text-ink transition-colors",
            focusRing
          )}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              setTempPacketName(packetName);
              setTempPacketDescription(packetDescription);
              setIsEditingPacket(true);
            }}
            className={cn(
              "group inline-flex items-center gap-1.5 max-w-full text-left rounded-card px-1.5 py-0.5 -ml-1.5 hover:bg-butter/[0.22] transition-colors",
              focusRing
            )}
            title={t.editPlanName}
          >
            <h2 className="text-base font-bold text-ink truncate">
              {packetName || <span className="text-ink-muted">{t.myTravelPlan}</span>}
            </h2>
            <Pencil className="h-3.5 w-3.5 text-ink-soft group-hover:text-ink flex-shrink-0" aria-hidden="true" />
          </button>
          <SaveStatus unsaved={Boolean(hasUnsavedChanges)} savedAt={lastSavedAt} isZh={language === "zh"} />
          <p className="text-xs text-ink-muted truncate mt-0.5">
            {packetDescription || (language === "zh" ? "点名称添加简介" : "Tap the name to add a summary")}
          </p>
        </div>

        {/* Share, then Save on the right: same order as the phone sheet */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSaving}
            onClick={handleOpenPublishDialog}
            className={cn(
              "h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1 hover:bg-butter/[0.22]",
              // Shared: a solid ink line and a deep mint icon; private: a dashed line, like an unstamped page
              shareMode !== "private" ? "border-ink" : "border-dashed border-ink/50"
            )}
          >
            <Share2 className={cn("h-3.5 w-3.5", shareMode !== "private" && "text-mint-deep")} aria-hidden="true" />
            <span>
              {shareMode === "private"
                ? language === "zh"
                  ? "分享"
                  : "Share"
                : getAccessLabel(shareMode, language === "zh")}
            </span>
          </Button>

          <Button
            variant="default"
            size="sm"
            disabled={isSaving}
            onClick={() => requestSave()}
            // The panel's one primary action: Button's default is the peach key with the press
            className="h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1 disabled:cursor-progress"
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{isSaving ? (language === "zh" ? "保存中" : "Saving") : t.save}</span>
          </Button>
        </div>
      </div>

      {/* Compact Single-Row Horizontal Day Pills + "+ 新一天" (Clean on both Mobile & Desktop!) */}
      <div className="px-3 max-md:h-12 md:py-2 border-b-[1.5px] border-dashed border-ink/20 flex items-center gap-1.5 overflow-x-auto scrollbar-hide flex-shrink-0">
        {Array.isArray(tracks) &&
          tracks.map((dayTrack, idx) => {
            const active = idx === safeDayIndex;
            const c = DAY_COLORS[idx % DAY_COLORS.length];
            const stopCount = dayTrack.markers?.length || 0;
            const dayNumberLabel = language === "zh" ? `第 ${idx + 1} 天` : `Day ${idx + 1}`;
            const customTitle = isDefaultDayLabel(dayTrack.dayText) ? "" : dayTrack.dayText;
            return (
              <button
                key={dayTrack.id || idx}
                type="button"
                // Phones: the selected pill carries the day's title, and tapping it again edits the day
                onClick={() => {
                  if (active && window.innerWidth < 768) startEditingDay(idx);
                  else onDaySelect(idx);
                }}
                aria-pressed={active}
                aria-label={
                  active
                    ? language === "zh"
                      ? `${dayNumberLabel}${customTitle ? `：${customTitle}` : ""}，${stopCount} 个地点。在手机上再点一次可编辑这一天`
                      : `${dayNumberLabel}${customTitle ? `: ${customTitle}` : ""}, ${plural(stopCount, "place")}. On phones, tap again to edit the day`
                    : undefined
                }
                // Same pill as the route viewer's day tabs: butter highlighter in an ink line when selected
                className={cn(
                  "tap-area px-3 max-md:h-9 md:py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 flex-shrink-0",
                  focusRing,
                  active
                    ? "border-2 border-ink bg-butter/[0.5] text-ink"
                    : "border-[1.5px] border-dashed border-ink/40 bg-paper text-ink-soft hover:border-solid hover:border-ink hover:text-ink"
                )}
              >
                {/* The day's colour as a small stamp dot, ringed in ink so it shows on the highlighter too */}
                <span
                  className="h-2.5 w-2.5 rounded-full ring-[1.5px] ring-ink/70 ring-offset-1 ring-offset-paper"
                  style={{ backgroundColor: c }}
                  aria-hidden="true"
                />
                <span>{dayNumberLabel}</span>
                {active && customTitle && (
                  <span className="md:hidden max-w-[7.5rem] truncate font-medium">· {customTitle}</span>
                )}
                {active && <Pencil className="md:hidden h-3 w-3 text-ink-soft" aria-hidden="true" />}
                <span className={cn("font-round font-semibold tabular-nums", active ? "text-ink" : "text-ink-muted")}>
                  {stopCount}
                </span>
              </button>
            );
          })}

        <button
          type="button"
          onClick={addNewDay}
          className={cn(
            "tap-area px-2.5 max-md:h-9 md:py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border-[1.5px] border-dashed border-ink/50 text-ink-soft hover:border-solid hover:border-ink hover:text-ink hover:bg-butter/[0.22] transition-colors flex items-center gap-1 flex-shrink-0",
            focusRing
          )}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{language === "zh" ? "新一天" : "Add Day"}</span>
        </button>
      </div>

      {/* Scrollable Day Content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {currentDay && (
          <div className="flex-1 overflow-y-auto pb-20 md:pb-0">
            {/* Current Day Info (desktop; on phones the selected day pill carries it) */}
            <div className="hidden md:block p-4 border-b-[1.5px] border-dashed border-ink/20">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: dayColor }}
                      />
                      <h3 className="text-base font-bold text-ink truncate">
                        {isDefaultDayLabel(currentDay.dayText)
                          ? language === "zh"
                            ? `第 ${safeDayIndex + 1} 天`
                            : `Day ${safeDayIndex + 1}`
                          : currentDay.dayText}
                      </h3>
                    </div>
                    <div className="flex gap-0.5 flex-shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => startEditingDay(safeDayIndex)}
                        aria-label={language === "zh" ? "编辑这一天的标题和说明" : "Edit the day's title and notes"}
                        className="tap-area w-10 h-9 md:w-8 md:h-8 rounded-card"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      {tracks.length > 1 && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setDayPendingDelete(safeDayIndex)}
                          aria-label={language === "zh" ? "删除这一天" : "Delete this day"}
                          className="tap-area w-10 h-9 md:w-8 md:h-8 rounded-card hover:text-peach-deep hover:bg-peach/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {currentDay.description && (
                    <p className="text-xs text-ink-soft mt-1.5 leading-relaxed">
                      {currentDay.description}
                    </p>
                  )}

                  {/* Daily Route Summary Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    <span className={factChip}>
                      <MapIcon className="w-3 h-3" aria-hidden="true" />
                      {language === "zh" ? `${markersCount} 个地点` : plural(markersCount, "place")}
                    </span>
                    {hasDayRouteStats && (
                      <>
                        <span className={factChip}>
                          <Route className="w-3 h-3" aria-hidden="true" />
                          {formatDistance(dayTotalDistance, language)}
                        </span>
                        <span className={factChip}>
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatDuration(dayTotalDuration, language)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
            </div>

            {/* Unified Route Toolbar (no duplicate!) */}
            <div className="px-3 py-2 md:p-4">
              <div className="flex items-center gap-1.5 mb-2 md:mb-3">
                <Select
                  value={transportMode}
                  onValueChange={(v) => onTransportModeChange?.(v)}
                >
                  <SelectTrigger className="tap-area w-[105px] h-9 rounded-card border-[1.5px] text-xs">
                    <SelectValue placeholder={t.transportMode} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="driving">{t.driving}</SelectItem>
                    <SelectItem value="walking">{t.walking}</SelectItem>
                    <SelectItem value="cycling">{t.cycling}</SelectItem>
                    <SelectItem value="transit">{t.transit}</SelectItem>
                  </SelectContent>
                </Select>
                {/* Generate route; with several days, the arrow offers all days at once (F21) */}
                <div ref={routeMenuRef} className="relative flex flex-1 min-w-0">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isRouting}
                    onClick={() => createTracksPath?.(transportMode)}
                    className={cn(
                      "tap-area flex-1 min-w-0 h-9 text-xs flex items-center justify-center gap-1.5",
                      toolButton,
                      tracks.length > 1 ? "rounded-l-card rounded-r-none" : "rounded-card"
                    )}
                  >
                    {isRouting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span className="truncate">{language === "zh" ? "生成路线" : "Route"}</span>
                  </Button>
                  {tracks.length > 1 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isRouting}
                      onClick={() => setRouteMenuOpen((v) => !v)}
                      aria-haspopup="menu"
                      aria-expanded={routeMenuOpen}
                      aria-label={language === "zh" ? "选择生成哪几天的路线" : "Choose which days to route"}
                      className={cn("tap-area h-9 w-9 px-0 -ml-[1.5px] rounded-l-none rounded-r-card", toolButton)}
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                  {routeMenuOpen && (
                    <div
                      role="menu"
                      className="j-paper absolute right-0 top-full z-30 mt-1 w-56 !rounded-card border-[1.5px] border-ink py-1 !shadow-lift"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setRouteMenuOpen(false);
                          createTracksPath?.(transportMode);
                        }}
                        className="w-full text-left px-3 min-h-11 md:min-h-9 text-sm text-ink-soft hover:bg-butter/[0.22] hover:text-ink focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
                      >
                        {language === "zh" ? `只生成第 ${safeDayIndex + 1} 天` : `Day ${safeDayIndex + 1} only`}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setRouteMenuOpen(false);
                          createAllTracksPath?.(transportMode);
                        }}
                        className="w-full text-left px-3 min-h-11 md:min-h-9 text-sm text-ink-soft hover:bg-butter/[0.22] hover:text-ink focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
                      >
                        {language === "zh" ? `为全部 ${tracks.length} 天生成路线` : `All ${tracks.length} days`}
                      </button>
                    </div>
                  )}
                </div>
                {markersCount >= 3 && onOptimizeDay && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isRouting}
                    onClick={() => onOptimizeDay(safeDayIndex)}
                    className={cn("tap-area h-9 px-2.5 rounded-card text-xs flex items-center gap-1", toolButton)}
                    title={language === "zh" ? "按距离重新排当天的顺序，少走回头路" : "Reorder the day's stops to cut backtracking"}
                  >
                    <Route className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{language === "zh" ? "排顺序" : "Reorder"}</span>
                  </Button>
                )}
              </div>

              {/* Phones: the day's totals and notes in one line, since the day header is folded into the pill */}
              {(hasDayRouteStats || currentDay.description) && (
                <p className="md:hidden -mt-0.5 mb-2 text-xs text-ink-soft truncate">
                  {[
                    hasDayRouteStats && formatDistance(dayTotalDistance, language),
                    hasDayRouteStats && formatDuration(dayTotalDuration, language),
                    currentDay.description,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}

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
                                  <div aria-hidden="true" className="self-stretch min-h-[20px] border-l-2 border-dashed border-ink/25 mt-0.5" />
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
                                        aria-expanded={
                                          legStat.transitSteps?.length ? !!expandedTransitLegs[key] : undefined
                                        }
                                        className={cn(
                                          "tap-area inline-flex flex-wrap items-center gap-1.5 text-micro text-ink-soft bg-paper-warm border-[1.5px] border-dashed border-ink/25 rounded-card px-2.5 py-1 text-left transition-colors",
                                          focusRing,
                                          legStat.transitSteps?.length
                                            ? "hover:border-solid hover:border-ink/60 hover:bg-butter/[0.18] cursor-pointer"
                                            : "cursor-default"
                                        )}
                                      >
                                        <TravelModeIcon mode={legStat.mode || transportMode} />
                                        {legStat.transitSummary && (
                                          <span className="font-semibold text-sky-deep">
                                            {legStat.transitSummary}
                                          </span>
                                        )}
                                        <span className="font-semibold text-ink">
                                          {formatDuration(legStat.duration, language)}
                                        </span>
                                        <span className="text-ink/40" aria-hidden="true">·</span>
                                        <span>{formatDistance(legStat.distance, language)}</span>
                                        {legStat.transitCost ? (
                                          <>
                                            <span className="text-ink/40" aria-hidden="true">·</span>
                                            <span className="font-semibold text-ink">
                                              ¥{legStat.transitCost}
                                            </span>
                                          </>
                                        ) : null}
                                        {legStat.transitSteps && legStat.transitSteps.length > 0 && (
                                          <span className="inline-flex items-center gap-0.5 text-micro font-semibold text-mint-deep ml-0.5">
                                            {expandedTransitLegs[key]
                                              ? language === "zh"
                                                ? "收起"
                                                : "Hide"
                                              : language === "zh"
                                              ? "详情"
                                              : "Details"}
                                            {expandedTransitLegs[key] ? (
                                              <ChevronUp className="w-3 h-3" aria-hidden="true" />
                                            ) : (
                                              <ChevronDown className="w-3 h-3" aria-hidden="true" />
                                            )}
                                          </span>
                                        )}
                                      </button>

                                      {expandedTransitLegs[key] &&
                                        legStat.transitSteps &&
                                        legStat.transitSteps.length > 0 && (
                                          <div className="mt-1.5 p-2.5 rounded-card bg-paper-warm border-[1.5px] border-ink/15 space-y-1.5 text-micro text-ink-soft">
                                            {legStat.transitSteps.map((st, sIdx) => (
                                              <div key={sIdx} className="flex items-start gap-1.5">
                                                <TravelModeIcon mode={st.type} className="mt-0.5 text-ink" />
                                                <span className="leading-snug">{st.text}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                    </div>
                                  ) : (
                                    <ArrowDown className="w-3 h-3 mt-1 text-ink/40" aria-hidden="true" />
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
                safeDayIndex > 0 ? (
                  <p className="rounded-card border-[1.5px] border-dashed border-ink/25 px-4 py-3 text-sm text-ink-soft leading-relaxed">
                    {language === "zh"
                      ? "这一天还没有地点。在地图上继续加，或在别的天的地点上点「⋯」，选「移到另一天」。"
                      : "No places on this day yet. Add some on the map, or open “⋯” on a place from another day and move it here."}
                  </p>
                ) : (
                <div className="rounded-card border-[1.5px] border-dashed border-ink/30 bg-paper-warm p-4 space-y-2.5">
                  <p className="text-sm font-bold text-ink">
                    {language === "zh" ? "还没有地点，可以这样开始：" : "No places yet. Start any of these ways:"}
                  </p>
                  {/* Text steps are padded like the bordered quick-pin button, so all four numbers line up */}
                  <ol className="grid grid-cols-1 gap-1.5 text-sm leading-relaxed text-ink-soft">
                    <li className="flex items-start gap-2 px-[11px]">
                      <span className="font-round font-semibold tabular-nums text-ink">1</span>
                      <span>
                        {language === "zh"
                          ? "在地图顶部的搜索框搜景点、餐厅或酒店"
                          : "Search a place in the bar at the top of the map"}
                      </span>
                    </li>
                    <li className="flex items-start gap-2 px-[11px]">
                      <span className="font-round font-semibold tabular-nums text-ink">2</span>
                      <span>
                        {language === "zh"
                          ? "点「+ 地点」（电脑上是地图右上角的「添加地点」），选类型后点地图落点，也可以直接长按地图"
                          : "Tap + Place (Add a place at the map's top right on a computer), pick a type, then tap the map, or long-press it"}
                      </span>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onOpenQuickPins?.()}
                        className={cn(
                          "w-full min-h-[44px] text-left flex items-center gap-2 bg-paper text-ink hover:bg-butter/[0.22] rounded-card px-2.5 py-2 border-[1.5px] border-ink transition-colors",
                          focusRing
                        )}
                      >
                        <span className="font-round font-semibold tabular-nums text-ink">3</span>
                        <span className="flex-1">
                          {language === "zh"
                            ? "从快捷标记添加：用你在路上记下的地点，或现在记下当前位置"
                            : "Add from quick pins: places you pinned on the go, or pin where you are now"}
                        </span>
                      </button>
                    </li>
                    <li className="flex items-start gap-2 px-[11px]">
                      <span className="font-round font-semibold tabular-nums text-ink">4</span>
                      <span>
                        {language === "zh"
                          ? "点「AI 规划」，说说去哪、玩几天"
                          : "Tap AI Planner and say where and for how long"}
                      </span>
                    </li>
                  </ol>
                </div>
                )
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
            {/* Only changes the editor; the toolbar's Save writes it to the server */}
            <Button onClick={handleSavePacketEdit}>
              {language === "zh" ? "完成" : "Done"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Day title and notes; on phones also the way to delete the day */}
      <Dialog open={editingDay !== null} onOpenChange={(open) => !open && setEditingDay(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {language === "zh"
                ? `编辑第 ${(editingDay ?? 0) + 1} 天`
                : `Edit day ${(editingDay ?? 0) + 1}`}
            </DialogTitle>
            <DialogDescription>
              {language === "zh" ? "读者会在这一天的开头看到标题和说明。" : "Readers see the title and notes at the start of this day."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="day-title">{language === "zh" ? "这一天的标题" : "Day title"}</Label>
              <Input
                id="day-title"
                value={dayTitle}
                onChange={(e) => setDayTitle(e.target.value)}
                placeholder={language === "zh" ? "例如：抵达成都，逛宽窄巷子" : "e.g. Arrive and walk the old town"}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="day-notes">{language === "zh" ? "这一天的说明（可选）" : "Notes for the day (optional)"}</Label>
              <Textarea
                id="day-notes"
                value={dayDescription}
                onChange={(e) => setDayDescription(e.target.value)}
                placeholder={
                  language === "zh" ? "例如：上午人少先去景区，晚上留给夜市" : "e.g. Go early before the crowds; keep the evening for the night market"
                }
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            {tracks.length > 1 && editingDay !== null && (
              <Button
                variant="ghost"
                onClick={() => {
                  const idx = editingDay;
                  setEditingDay(null);
                  setDayPendingDelete(idx);
                }}
                className="sm:mr-auto text-peach-deep hover:text-peach-deep hover:bg-peach/10"
              >
                <Trash2 className="h-4 w-4 mr-1.5" aria-hidden="true" />
                {language === "zh" ? "删除这一天" : "Delete day"}
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditingDay(null)}>
              {t.cancel}
            </Button>
            <Button onClick={saveDayEdit}>
              {language === "zh" ? "完成" : "Done"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Before a first save or a share: name the route, and say that sharing saves first (F4/F34) */}
      <Dialog open={preSave !== null} onOpenChange={(open) => !open && !isSaving && closePreSave(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmPreSave();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {preSave?.reason === "share" && preSave.needSave
                  ? language === "zh"
                    ? "分享前先保存"
                    : "Save before sharing"
                  : language === "zh"
                  ? "给路线起个名字"
                  : "Name your route"}
              </DialogTitle>
              <DialogDescription>
                {preSave?.reason === "share" && preSave.needSave
                  ? language === "zh"
                    ? "分享的是保存后的路线。继续会先把现在的修改保存到你的账号，再选分享方式。"
                    : "Sharing uses the saved route. Continuing saves your current edits to your account first, then you choose how to share."
                  : language === "zh"
                  ? "读者会看到这个名字，之后也可以改。"
                  : "Readers see this name. You can change it later."}
              </DialogDescription>
            </DialogHeader>
            {preSave?.needName && (
              <div className="space-y-2 pt-4">
                <Label htmlFor="pre-save-name">{t.planName}</Label>
                <Input
                  id="pre-save-name"
                  autoFocus
                  value={preSaveName}
                  onChange={(e) => {
                    setPreSaveName(e.target.value);
                    if (preSaveError) setPreSaveError("");
                  }}
                  placeholder={t.enterTravelPlanName}
                  aria-invalid={Boolean(preSaveError)}
                  aria-describedby={preSaveError ? "pre-save-name-error" : undefined}
                />
                {preSaveError && (
                  <p id="pre-save-name-error" className="text-xs text-peach-deep">
                    {preSaveError}
                  </p>
                )}
              </div>
            )}
            <DialogFooter className="gap-2 sm:gap-2 pt-5">
              <Button type="button" variant="outline" disabled={isSaving} onClick={() => closePreSave(null)}>
                {t.cancel}
              </Button>
              <Button type="submit" disabled={isSaving} autoFocus={!preSave?.needName}>
                {isSaving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" aria-hidden="true" />}
                {preSave?.reason === "share"
                  ? language === "zh"
                    ? "保存并继续"
                    : "Save and continue"
                  : t.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Day Confirmation Dialog */}
      <Dialog open={dayPendingDelete !== null} onOpenChange={(open) => !open && setDayPendingDelete(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>
              {language === "zh" ? "删除这一天？" : "Delete this day?"}
            </DialogTitle>
            <DialogDescription>
              {dayPendingDelete !== null && tracks[dayPendingDelete]
                ? language === "zh"
                  ? `将删除「${tracks[dayPendingDelete].dayText}」及其包含的 ${tracks[dayPendingDelete].markers?.length || 0} 个地点。`
                  : `This will remove "${tracks[dayPendingDelete].dayText}" and its ${tracks[dayPendingDelete].markers?.length || 0} place(s).`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDayPendingDelete(null)}>
              {t.cancel}
            </Button>
            <Button variant="destructive" onClick={confirmDeleteDay}>
              {t.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ShareManagerDialog
        packet={currentPacket?.id ? currentPacket : null}
        open={showAccessDialog}
        onOpenChange={setShowAccessDialog}
        onSaved={(update) => {
          onPacketUpdate?.({ ...currentPacket, ...update });
          if (update.description) onPacketDescriptionChange?.(update.description);
        }}
      />
    </div>
  );
};

const TravelTracksLoading: React.FC = () => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  return (
    <div className="w-full md:w-[400px] h-full flex items-center justify-center" role="status">
      <div className="text-center">
        <Loader2 className="w-6 h-6 mx-auto mb-2 text-peach-deep animate-spin" aria-hidden="true" />
        <p className="text-sm text-ink-soft">{t.loading}</p>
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

/** Words, not a coloured dot: whether the work is safe and where it is (F5/F6) */
function SaveStatus({ unsaved, savedAt, isZh }: { unsaved: boolean; savedAt: Date | null; isZh: boolean }) {
  if (unsaved) {
    return (
      // Not saved is a caution, not an error: ink on a butter highlighter, not red
      <p className="text-xs text-ink-soft mt-0.5" role="status">
        <span className="font-semibold text-ink bg-butter/[0.4] rounded-sm px-1">{isZh ? "未保存" : "Not saved"}</span>
        {isZh ? " · 修改已暂存在这台设备上" : " · changes kept on this device"}
      </p>
    );
  }
  if (savedAt) {
    const time = savedAt.toLocaleTimeString(isZh ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit" });
    return (
      <p className="text-xs text-mint-deep mt-0.5" role="status">
        {isZh ? `已保存 ${time}` : `Saved ${time}`}
      </p>
    );
  }
  return null;
}
