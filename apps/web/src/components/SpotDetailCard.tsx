"use client";

import React, { useEffect, useRef, useState } from "react";
import type mapboxgl from "mapbox-gl";
import { parseMarkerDescription, sanitizeHttpUrl } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { toast } from "@/components/ui/toaster";
import { JournalButton } from "@/components/journal";
import { SpotPhotoGallery } from "@/components/SpotPhotos";
import { CARD_WIDTH, placeCard, type CardPosition } from "@/lib/cardPosition";
import { dayColor } from "@/lib/dayColors";
import { cn } from "@/lib/utils";
import {
  X,
  ArrowLeft,
  Ticket,
  DoorOpen,
  Clock,
  Lightbulb,
  ExternalLink,
  Pencil,
  Navigation,
  MapPin,
  Copy,
  Plus,
  ChevronLeft,
  ChevronRight,
  Stamp,
} from "lucide-react";

export interface SpotDetailData {
  dayIndex: number;
  trackIndex: number;
  title: string;
  type: string;
  description?: string;
  lng: number;
  lat: number;
  dayColor?: string;
}

interface Props {
  spot: SpotDetailData | null;
  mapInstance?: mapboxgl.Map | null;
  /** "floating" = Desktop anchored above marker; "sheet" = Flush inside mobile bottom sheet */
  variant?: "floating" | "sheet";
  /** When true, "floating" variant only shows on md+ (mobile renders "sheet" variant instead) */
  hideOnMobile?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onNavigate?: (spot: SpotDetailData) => void;
  /** Step through the day's stops without going back to the list */
  onPrev?: () => void;
  onNext?: () => void;
  /** Stamp the stop as visited, or take the stamp off; left out where stamps are not available */
  onToggleStamp?: () => void;
  stamped?: boolean;
  /** e.g. "2 / 5" */
  position?: string;
}

export const SpotDetailCard: React.FC<Props> = ({
  spot,
  mapInstance,
  variant = "floating",
  hideOnMobile = false,
  onClose,
  onEdit,
  onNavigate,
  onPrev,
  onNext,
  onToggleStamp,
  stamped = false,
  position,
}) => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const cardRef = useRef<HTMLDivElement>(null);
  const [anchorPos, setAnchorPos] = useState<CardPosition | null>(null);

  // Project marker coordinates to screen position inside map container (desktop md+ only)
  useEffect(() => {
    if (variant !== "floating" || !spot || !mapInstance) {
      setAnchorPos(null);
      return;
    }

    const updatePosition = () => {
      try {
        const container = mapInstance.getContainer();
        const card = cardRef.current;
        if (window.innerWidth < 768 || !container || !card) {
          setAnchorPos(null);
          return;
        }
        const { width, height } = container.getBoundingClientRect();
        const pin = mapInstance.project([spot.lng, spot.lat]);
        setAnchorPos(placeCard({ x: pin.x, y: pin.y }, { width, height }, card.offsetHeight));
      } catch {
        setAnchorPos(null);
      }
    };

    updatePosition();
    // "move" also fires for every zoom frame
    mapInstance.on("move", updatePosition);
    mapInstance.on("resize", updatePosition);
    // The height depends on the stop's photos and text
    const observer = new ResizeObserver(updatePosition);
    if (cardRef.current) observer.observe(cardRef.current);

    return () => {
      mapInstance.off("move", updatePosition);
      mapInstance.off("resize", updatePosition);
      observer.disconnect();
    };
  }, [variant, spot, mapInstance]);

  if (!spot) return null;

  const meta = parseMarkerDescription(spot.description);
  const categoryLabel = getMarkerLabel(spot.type || "star", language);
  const accentColor = spot.dayColor || dayColor(0);
  const photos = meta.images && meta.images.length > 0 ? meta.images : meta.imageUrl ? [meta.imageUrl] : [];
  const coordsLabel = `${spot.lng.toFixed(4)}, ${spot.lat.toFixed(4)}`;

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(`${spot.lat.toFixed(6)},${spot.lng.toFixed(6)}`);
      toast.success(language === "zh" ? "已复制精准经纬度坐标" : "Coordinates copied");
    } catch {
      toast.error(language === "zh" ? "复制失败" : "Copy failed");
    }
  };

  const compositeBody = (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sheet back bar (mobile integrated mode) */}
      {variant === "sheet" && (
        <div className="flex items-center justify-between px-4 py-1 border-b-[1.5px] border-dashed border-ink/20 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="tap-area inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-mint-deep hover:text-ink"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {language === "zh" ? "返回列表" : "Back to list"}
          </button>
          <span className="text-micro text-ink-muted font-round tabular-nums">
            {position || (language === "zh" ? `第 ${spot.trackIndex + 1} 站` : `Stop ${spot.trackIndex + 1}`)}
          </span>
        </div>
      )}

      {/* Multi-photo horizontal gallery OR stylish category banner */}
      {photos.length > 0 ? (
        <div className="relative flex-shrink-0">
          <SpotPhotoGallery photos={photos} title={spot.title} />
          {variant === "floating" && (
            <button
              onClick={onClose}
              className="absolute top-2 right-2 w-9 h-9 rounded-full border-[1.5px] border-ink bg-paper text-ink hover:bg-butter/[0.4] flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep"
              aria-label={language === "zh" ? "关闭" : "Close"}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div
          className="relative px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-2 flex-shrink-0"
          style={{ backgroundColor: `${accentColor}12` }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-full text-paper font-round text-sm font-semibold tabular-nums flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              {spot.trackIndex + 1}
            </div>
            <div className="min-w-0">
              <h4 className="font-display text-ink text-[19px] leading-snug tracking-[0.02em]">{spot.title}</h4>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="inline-flex items-center text-micro font-semibold text-ink bg-paper border-[1.5px] border-ink/40 rounded-full px-2 py-px">
                  {categoryLabel}
                </span>
                {meta.tags?.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center text-micro font-medium text-ink-soft bg-paper border border-dashed border-ink/35 rounded-full px-2 py-px"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {variant === "floating" && (
            <button
              onClick={onClose}
              className="w-9 h-9 -mr-1 -mt-1 rounded-full text-ink-muted hover:text-ink hover:bg-butter/[0.3] flex items-center justify-center flex-shrink-0 transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep"
              aria-label={language === "zh" ? "关闭" : "Close"}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Scrollable Composite Content */}
      <div className={cn("p-3.5 space-y-3 overflow-y-auto min-h-0", variant === "floating" ? "max-h-[340px]" : "flex-1")}>
        {/* Title & tags when photos were rendered above */}
        {photos.length > 0 && (
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-7 h-7 rounded-full text-paper font-round text-sm font-semibold tabular-nums flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                {spot.trackIndex + 1}
              </span>
              <h4 className="font-display text-ink text-[19px] leading-snug tracking-[0.02em] truncate">{spot.title}</h4>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className="text-micro font-semibold text-ink bg-paper border-[1.5px] border-ink/40 rounded-full px-2 py-px">
                {categoryLabel}
              </span>
              {meta.tags?.map((tag) => (
                <span
                  key={tag}
                  className="text-micro font-medium text-ink-soft bg-paper border border-dashed border-ink/35 rounded-full px-2 py-px"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 2x2 Composite Practical Info Cards */}
        {(meta.ticket || meta.duration || meta.entrance || onEdit) && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          {meta.ticket ? (
            <div className="rounded-card bg-paper-warm border-[1.5px] border-ink/15 p-2">
              <div className="flex items-center gap-1 text-micro font-semibold text-ink-muted">
                <Ticket className="w-3 h-3" />
                {language === "zh" ? "门票/预约" : "Tickets"}
              </div>
              <p className="text-ink font-medium mt-0.5 line-clamp-2 leading-snug">{meta.ticket}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-card border-[1.5px] border-dashed border-ink/35 hover:border-ink hover:bg-butter/[0.18] p-2 text-left transition-colors"
            >
              <div className="flex items-center gap-1 text-micro font-semibold text-mint-deep">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充门票/预约" : "Add tickets"}
              </div>
            </button>
          ) : null}

          {meta.duration ? (
            <div className="rounded-card bg-paper-warm border-[1.5px] border-ink/15 p-2">
              <div className="flex items-center gap-1 text-micro font-semibold text-ink-muted">
                <Clock className="w-3 h-3" />
                {language === "zh" ? "建议时长" : "Duration"}
              </div>
              <p className="text-ink font-medium mt-0.5 line-clamp-2 leading-snug">{meta.duration}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-card border-[1.5px] border-dashed border-ink/35 hover:border-ink hover:bg-butter/[0.18] p-2 text-left transition-colors"
            >
              <div className="flex items-center gap-1 text-micro font-semibold text-mint-deep">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充建议时长" : "Add duration"}
              </div>
            </button>
          ) : null}

          {meta.entrance && (
            <div className="col-span-2 rounded-card bg-paper-warm border-[1.5px] border-ink/15 p-2">
              <div className="flex items-center gap-1 text-micro font-semibold text-ink-muted">
                <DoorOpen className="w-3 h-3" />
                {language === "zh" ? "推荐入口 / 交通贴士" : "Entrance & Access"}
              </div>
              <p className="text-ink font-medium mt-0.5 leading-snug">{meta.entrance}</p>
            </div>
          )}
        </div>
        )}

        {/* Main Guide Description */}
        {meta.summary && (
          <div className="text-[13px] text-ink-soft leading-relaxed whitespace-pre-wrap">
            {meta.summary}
          </div>
        )}

        {/* Pitfall / Pro Tips Callout */}
        {meta.tips && (
          <div className="flex items-start gap-2 bg-butter/[0.2] border-[1.5px] border-dashed border-butter-deep/60 rounded-card p-2.5 text-xs text-ink">
            <Lightbulb className="w-4 h-4 text-butter-deep flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold">
                {language === "zh" ? "避坑/独家贴士：" : "Pro Tip: "}
              </span>
              <span className="whitespace-pre-wrap">{meta.tips}</span>
            </div>
          </div>
        )}

        {/* Reference / Booking Link */}
        {(() => {
          const safeRefUrl = sanitizeHttpUrl(meta.refUrl);
          if (!safeRefUrl) return null;
          return (
            <a
              href={safeRefUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between min-h-11 px-3 py-2 rounded-card border-[1.5px] border-ink/25 bg-paper hover:border-ink hover:bg-butter/[0.18] text-xs font-semibold text-mint-deep transition-colors"
            >
              <span>{language === "zh" ? "查看官方/购票链接" : "Open booking / reference link"}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          );
        })()}
        {/* Coordinates are for the rare copy into another app: a quiet footnote after the guide, not main info */}
        <button
          type="button"
          onClick={handleCopyCoords}
          className="w-full flex items-center justify-between rounded-lg px-1 py-1 max-md:min-h-11 text-micro text-ink-muted hover:text-ink transition-colors"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <MapPin className="w-3 h-3 text-ink/40 flex-shrink-0" aria-hidden="true" />
            <span className="font-round tabular-nums">{coordsLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-mint-deep font-semibold flex-shrink-0">
            <Copy className="w-3 h-3" aria-hidden="true" />
            {language === "zh" ? "复制坐标" : "Copy coordinates"}
          </span>
        </button>
      </div>

      {/* Action Footer */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 border-t-[1.5px] border-dashed border-ink/20 flex-shrink-0">
        {onEdit && (
          <JournalButton variant="primary" size="sm" onClick={onEdit} className="flex-1 min-h-11 md:min-h-9 text-xs">
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            {language === "zh" ? "编辑攻略详情" : "Edit Guide"}
          </JournalButton>
        )}
        {(onPrev || onNext) && (
          <JournalButton
            variant="paper"
            onClick={onPrev}
            disabled={!onPrev}
            aria-label={language === "zh" ? "上一站" : "Previous stop"}
            className="!min-h-0 h-11 w-11 md:h-9 md:w-9 !p-0 !rounded-card flex-shrink-0"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </JournalButton>
        )}
        {onNavigate && (
          // Navigating is the one thing this card makes happen, unless it sits in the editor next to Edit
          <JournalButton
            variant={onEdit ? "paper" : "primary"}
            size="sm"
            onClick={() => onNavigate(spot)}
            className={cn("min-h-11 md:min-h-9 text-xs", onEdit ? "!px-3" : "flex-1")}
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            {language === "zh" ? "实时导航" : "Navigate"}
          </JournalButton>
        )}
        {onToggleStamp && (
          <JournalButton
            variant="paper"
            size="sm"
            onClick={onToggleStamp}
            aria-label={(stamped ? t.stampDoneLabel : t.stampAddLabel).replace("{name}", () => spot.title)}
            className={cn(
              "min-h-11 md:min-h-9 text-xs !px-3 gap-1.5 flex-shrink-0",
              stamped && "!border-mint-deep !bg-mint/[0.14] !font-bold !text-mint-deep"
            )}
          >
            <Stamp className="w-3.5 h-3.5" aria-hidden="true" />
            {stamped ? t.stampDone : t.stampAdd}
          </JournalButton>
        )}
        {(onPrev || onNext) && (
          <JournalButton
            variant="paper"
            onClick={onNext}
            disabled={!onNext}
            aria-label={language === "zh" ? "下一站" : "Next stop"}
            className="!min-h-0 h-11 w-11 md:h-9 md:w-9 !p-0 !rounded-card flex-shrink-0"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </JournalButton>
        )}
      </div>
    </div>
  );

  // Mobile Bottom Sheet integrated variant
  if (variant === "sheet") {
    return <div className="w-full h-full flex flex-col bg-paper text-ink overflow-hidden">{compositeBody}</div>;
  }

  // Desktop marker-anchored floating popover (and mobile bottom fallback if hideOnMobile is false)
  return (
    <div
      ref={cardRef}
      className={cn(
        "z-40",
        hideOnMobile ? "hidden md:block" : "block",
        anchorPos
          ? "md:absolute"
          : "fixed md:absolute bottom-4 left-4 right-4 md:right-auto md:bottom-16 md:left-4 md:w-[356px]"
      )}
      style={
        anchorPos
          ? {
              left: `${anchorPos.left}px`,
              top: `${anchorPos.top}px`,
              width: `${CARD_WIDTH}px`,
            }
          : undefined
      }
    >
      <div
        className="j-paper flex flex-col rounded-card border-[1.5px] border-ink shadow-lift overflow-hidden animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
        style={anchorPos ? { maxHeight: `${anchorPos.maxHeight}px` } : undefined}
      >
        {compositeBody}
      </div>

      {/* Pointer arrow anchored straight toward the map marker */}
      {anchorPos && anchorPos.side !== "beside" && (
        <div
          className="hidden md:block absolute w-3.5 h-3.5 bg-paper border-ink rotate-45"
          style={{
            left: `calc(50% + ${anchorPos.caretOffset}px - 7px)`,
            ...(anchorPos.side === "below"
              ? { top: "-7px", borderTopWidth: "1.5px", borderLeftWidth: "1.5px" }
              : { bottom: "-7px", borderBottomWidth: "1.5px", borderRightWidth: "1.5px" }),
          }}
        />
      )}
    </div>
  );
};
