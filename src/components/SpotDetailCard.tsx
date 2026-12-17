"use client";

import React, { useEffect, useRef, useState } from "react";
import type mapboxgl from "mapbox-gl";
import { parseMarkerDescription, sanitizeHttpUrl } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { SpotPhotoGallery } from "@/components/SpotPhotos";
import { CARD_WIDTH, placeCard, type CardPosition } from "@/lib/cardPosition";
import { BRAND_HEX } from "@/lib/dayColors";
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
  position,
}) => {
  const { language } = useLanguageStore();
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
  const accentColor = spot.dayColor || BRAND_HEX;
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
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-gray-50/70 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="tap-area inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-900"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {language === "zh" ? "返回列表" : "Back to list"}
          </button>
          <span className="text-[11px] text-gray-600 tabular-nums">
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
              className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center transition"
              aria-label={language === "zh" ? "关闭" : "Close"}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div
          className="relative px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-2 flex-shrink-0"
          style={{ backgroundColor: `${accentColor}14` }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl text-white text-xs font-bold flex items-center justify-center flex-shrink-0 shadow-sm"
              style={{ backgroundColor: accentColor }}
            >
              {spot.trackIndex + 1}
            </div>
            <div className="min-w-0">
              <h4 className="font-bold text-gray-900 text-base leading-snug">{spot.title}</h4>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="inline-flex items-center text-[11px] font-semibold text-brand-700 bg-white/90 border border-brand-100 rounded-full px-2 py-0.5">
                  {categoryLabel}
                </span>
                {meta.tags?.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center text-[11px] font-medium text-gray-700 bg-white/90 border border-gray-200 rounded-full px-2 py-0.5"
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
              className="w-7 h-7 rounded-full bg-white/80 hover:bg-white text-gray-500 hover:text-gray-700 flex items-center justify-center flex-shrink-0 transition shadow-sm"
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
                className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                {spot.trackIndex + 1}
              </span>
              <h4 className="font-bold text-gray-900 text-base truncate">{spot.title}</h4>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className="text-[11px] font-medium text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                {categoryLabel}
              </span>
              {meta.tags?.map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] font-medium text-gray-700 bg-gray-100 rounded-full px-2 py-0.5"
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
            <div className="rounded-xl bg-gray-50 border border-gray-200 p-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                <Ticket className="w-3 h-3" />
                {language === "zh" ? "门票/预约" : "Tickets"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 line-clamp-2 leading-snug">{meta.ticket}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-xl border border-dashed border-gray-300 hover:bg-brand-50/60 p-2 text-left transition"
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充门票/预约" : "Add tickets"}
              </div>
            </button>
          ) : null}

          {meta.duration ? (
            <div className="rounded-xl bg-gray-50 border border-gray-200 p-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                <Clock className="w-3 h-3" />
                {language === "zh" ? "建议时长" : "Duration"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 line-clamp-2 leading-snug">{meta.duration}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-xl border border-dashed border-gray-300 hover:bg-brand-50/60 p-2 text-left transition"
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充建议时长" : "Add duration"}
              </div>
            </button>
          ) : null}

          {meta.entrance && (
            <div className="col-span-2 rounded-xl bg-gray-50 border border-gray-200 p-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                <DoorOpen className="w-3 h-3" />
                {language === "zh" ? "推荐入口 / 交通贴士" : "Entrance & Access"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 leading-snug">{meta.entrance}</p>
            </div>
          )}
        </div>
        )}

        {/* Main Guide Description */}
        {meta.summary && (
          <div className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap bg-white rounded-xl">
            {meta.summary}
          </div>
        )}

        {/* Pitfall / Pro Tips Callout */}
        {meta.tips && (
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200/80 rounded-xl p-2.5 text-xs text-amber-900">
            <Lightbulb className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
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
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100/80 border border-brand-100 text-xs font-semibold text-brand-700 transition"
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
          className="w-full flex items-center justify-between rounded-lg px-1 py-1 max-md:min-h-11 text-[11px] text-gray-500 hover:text-gray-700 transition-colors"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <MapPin className="w-3 h-3 text-gray-400 flex-shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{coordsLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-brand-700 font-medium flex-shrink-0">
            <Copy className="w-3 h-3" aria-hidden="true" />
            {language === "zh" ? "复制坐标" : "Copy coordinates"}
          </span>
        </button>
      </div>

      {/* Action Footer */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 border-t border-gray-100 bg-white flex-shrink-0">
        {onEdit && (
          <Button
            size="sm"
            onClick={onEdit}
            className="flex-1 h-11 md:h-9 rounded-xl text-xs bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
          >
            <Pencil className="w-3.5 h-3.5 mr-1.5" />
            {language === "zh" ? "编辑攻略详情" : "Edit Guide"}
          </Button>
        )}
        {(onPrev || onNext) && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={onPrev}
            disabled={!onPrev}
            aria-label={language === "zh" ? "上一站" : "Previous stop"}
            className="h-11 w-11 md:h-9 md:w-9 rounded-xl flex-shrink-0"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </Button>
        )}
        {onNavigate && (
          <Button
            size="sm"
            variant={onEdit ? "outline" : "default"}
            onClick={() => onNavigate(spot)}
            className={
              onEdit
                ? "h-11 md:h-9 px-3 rounded-xl text-xs border-brand-200 text-brand-700 bg-white hover:bg-brand-50 font-semibold"
                : "flex-1 h-11 md:h-9 rounded-xl text-xs bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
            }
          >
            <Navigation className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {language === "zh" ? "实时导航" : "Navigate"}
          </Button>
        )}
        {(onPrev || onNext) && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={onNext}
            disabled={!onNext}
            aria-label={language === "zh" ? "下一站" : "Next stop"}
            className="h-11 w-11 md:h-9 md:w-9 rounded-xl flex-shrink-0"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );

  // Mobile Bottom Sheet integrated variant
  if (variant === "sheet") {
    return <div className="w-full h-full flex flex-col bg-white overflow-hidden">{compositeBody}</div>;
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
        className="relative flex flex-col bg-white rounded-2xl shadow-xl border border-brand-200/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        style={anchorPos ? { maxHeight: `${anchorPos.maxHeight}px` } : undefined}
      >
        {compositeBody}
      </div>

      {/* Pointer arrow anchored straight toward the map marker */}
      {anchorPos && anchorPos.side !== "beside" && (
        <div
          className="hidden md:block absolute w-3.5 h-3.5 bg-white border-brand-200/80 rotate-45 shadow-sm"
          style={{
            left: `calc(50% + ${anchorPos.caretOffset}px - 7px)`,
            ...(anchorPos.side === "below"
              ? { top: "-7px", borderTopWidth: "1px", borderLeftWidth: "1px" }
              : { bottom: "-7px", borderBottomWidth: "1px", borderRightWidth: "1px" }),
          }}
        />
      )}
    </div>
  );
};
