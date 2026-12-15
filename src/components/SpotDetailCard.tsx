"use client";

import React, { useEffect, useState } from "react";
import mapboxgl from "mapbox-gl";
import { parseMarkerDescription, sanitizeHttpUrl } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useLanguageStore } from "@/store/languageStore";
import { toast } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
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
}

export const SpotDetailCard: React.FC<Props> = ({
  spot,
  mapInstance,
  variant = "floating",
  hideOnMobile = false,
  onClose,
  onEdit,
  onNavigate,
}) => {
  const { language } = useLanguageStore();
  const [anchorPos, setAnchorPos] = useState<{
    left: number;
    top: number;
    caretOffset: number;
    placeBelow: boolean;
  } | null>(null);

  // Project marker coordinates to screen position inside map container (desktop md+ only)
  useEffect(() => {
    if (
      variant !== "floating" ||
      !spot ||
      !mapInstance ||
      (typeof window !== "undefined" && window.innerWidth < 768)
    ) {
      setAnchorPos(null);
      return;
    }

    const updatePosition = () => {
      try {
        if (typeof window !== "undefined" && window.innerWidth < 768) {
          setAnchorPos(null);
          return;
        }
        const container = mapInstance.getContainer();
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const pt = mapInstance.project([spot.lng, spot.lat]);

        const cardWidth = 356;
        const halfW = cardWidth / 2;
        const margin = 12;

        // Clamp horizontal center so card never clips off left/right of map
        const clampedCenterX = Math.min(
          Math.max(pt.x, halfW + margin),
          Math.max(halfW + margin, rect.width - halfW - margin)
        );
        const caretOffset = pt.x - clampedCenterX;

        // If marker is too close to the top of the map, place popover below the marker instead
        const placeBelow = pt.y < 290;
        const top = placeBelow ? pt.y + 34 : pt.y - 62;

        setAnchorPos({
          left: clampedCenterX,
          top,
          caretOffset: Math.max(-halfW + 24, Math.min(halfW - 24, caretOffset)),
          placeBelow,
        });
      } catch {
        setAnchorPos(null);
      }
    };

    updatePosition();
    mapInstance.on("move", updatePosition);
    mapInstance.on("zoom", updatePosition);
    mapInstance.on("resize", updatePosition);

    return () => {
      mapInstance.off("move", updatePosition);
      mapInstance.off("zoom", updatePosition);
      mapInstance.off("resize", updatePosition);
    };
  }, [variant, spot, mapInstance]);

  if (!spot) return null;

  const meta = parseMarkerDescription(spot.description);
  const categoryLabel = getMarkerLabel(spot.type || "star", language);
  const accentColor = spot.dayColor || "#7C3AED";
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
    <div className="flex flex-col h-full">
      {/* Sheet back bar (mobile integrated mode) */}
      {variant === "sheet" && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-gray-50/70 flex-shrink-0">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 hover:text-purple-900"
          >
            <ArrowLeft className="w-4 h-4" />
            {language === "zh" ? "返回行程列表" : "Back to Itinerary"}
          </button>
          <span className="text-[11px] text-gray-400">
            {language === "zh" ? `第 ${spot.trackIndex + 1} 站` : `Stop ${spot.trackIndex + 1}`}
          </span>
        </div>
      )}

      {/* Multi-photo horizontal gallery OR stylish category banner */}
      {photos.length > 0 ? (
        <div className="relative flex gap-1.5 overflow-x-auto bg-gray-100 p-1.5 flex-shrink-0 snap-x">
          {photos.map((src, idx) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={idx}
              src={src}
              alt={`${spot.title}-${idx + 1}`}
              className={cn(
                "h-28 object-cover rounded-xl snap-center flex-shrink-0",
                photos.length === 1 ? "w-full" : "w-56"
              )}
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          ))}
          {variant === "floating" && (
            <button
              onClick={onClose}
              className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div
          className="relative px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-2 flex-shrink-0"
          style={{
            background: `linear-gradient(135deg, ${accentColor}15, #EC489912)`,
          }}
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
                <span className="inline-flex items-center text-[11px] font-semibold text-purple-700 bg-white/90 border border-purple-100 rounded-full px-2 py-0.5">
                  {categoryLabel}
                </span>
                {meta.tags?.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center text-[10px] font-semibold text-pink-700 bg-pink-50 border border-pink-100 rounded-full px-2 py-0.5"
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
              className="w-7 h-7 rounded-full bg-white/80 hover:bg-white text-gray-400 hover:text-gray-600 flex items-center justify-center flex-shrink-0 transition shadow-sm"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Scrollable Composite Content */}
      <div className={cn("p-3.5 space-y-3 overflow-y-auto", variant === "floating" ? "max-h-[340px]" : "flex-1")}>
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
              <span className="text-[11px] font-medium text-purple-700 bg-purple-50 rounded-full px-2 py-0.5">
                {categoryLabel}
              </span>
              {meta.tags?.map((tag) => (
                <span
                  key={tag}
                  className="text-[10px] font-semibold text-pink-700 bg-pink-50 border border-pink-100 rounded-full px-2 py-0.5"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 2x2 Composite Practical Info Cards */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          {meta.ticket ? (
            <div className="rounded-xl bg-pink-50/70 border border-pink-100 p-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-pink-600">
                <Ticket className="w-3 h-3" />
                {language === "zh" ? "门票/预约" : "Tickets"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 line-clamp-2 leading-snug">{meta.ticket}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-xl border border-dashed border-pink-200 hover:bg-pink-50/60 p-2 text-left transition"
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-pink-500">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充门票/预约" : "Add tickets"}
              </div>
            </button>
          ) : null}

          {meta.duration ? (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
                <Clock className="w-3 h-3" />
                {language === "zh" ? "建议时长" : "Duration"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 line-clamp-2 leading-snug">{meta.duration}</p>
            </div>
          ) : onEdit ? (
            <button
              onClick={onEdit}
              className="rounded-xl border border-dashed border-emerald-200 hover:bg-emerald-50/60 p-2 text-left transition"
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
                <Plus className="w-3 h-3" />
                {language === "zh" ? "补充建议时长" : "Add duration"}
              </div>
            </button>
          ) : null}

          {meta.entrance && (
            <div className="col-span-2 rounded-xl bg-sky-50/70 border border-sky-100 p-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-sky-600">
                <DoorOpen className="w-3 h-3" />
                {language === "zh" ? "推荐入口 / 交通贴士" : "Entrance & Access"}
              </div>
              <p className="text-gray-800 font-medium mt-0.5 leading-snug">{meta.entrance}</p>
            </div>
          )}

          {/* Coordinate pill with 1-tap copy */}
          <button
            type="button"
            onClick={handleCopyCoords}
            className="col-span-2 flex items-center justify-between rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200/70 px-2.5 py-1.5 text-[11px] text-gray-500 transition"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <MapPin className="w-3 h-3 text-purple-500 flex-shrink-0" />
              <span className="font-mono">{coordsLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-purple-600 font-medium flex-shrink-0">
              <Copy className="w-3 h-3" />
              {language === "zh" ? "复制坐标" : "Copy"}
            </span>
          </button>
        </div>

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
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100/80 border border-purple-100 text-xs font-semibold text-purple-700 transition"
            >
              <span>{language === "zh" ? "查看官方/购票链接" : "Open booking / reference link"}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          );
        })()}
      </div>

      {/* Action Footer */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 border-t border-gray-100 bg-white flex-shrink-0">
        {onEdit && (
          <Button
            size="sm"
            onClick={onEdit}
            className="flex-1 h-9 rounded-xl text-xs bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 font-semibold"
          >
            <Pencil className="w-3.5 h-3.5 mr-1.5" />
            {language === "zh" ? "编辑攻略详情" : "Edit Guide"}
          </Button>
        )}
        {onNavigate && (
          <Button
            size="sm"
            variant={onEdit ? "outline" : "default"}
            onClick={() => onNavigate(spot)}
            className={
              onEdit
                ? "h-9 px-3 rounded-xl text-xs border-emerald-300 text-emerald-700 bg-emerald-50/60 hover:bg-emerald-100 font-semibold"
                : "flex-1 h-9 rounded-xl text-xs bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-0 font-semibold"
            }
          >
            <Navigation className="w-3.5 h-3.5 mr-1.5" />
            {language === "zh" ? "实时导航" : "Navigate"}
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
              width: "356px",
              transform: anchorPos.placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
            }
          : undefined
      }
    >
      <div className="relative bg-white/98 backdrop-blur-md rounded-2xl shadow-2xl border border-purple-200/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {compositeBody}
      </div>

      {/* Pointer arrow anchored straight toward the map marker */}
      {anchorPos && (
        <div
          className="hidden md:block absolute w-3.5 h-3.5 bg-white border-purple-200/80 rotate-45 shadow-sm"
          style={{
            left: `calc(50% + ${anchorPos.caretOffset}px - 7px)`,
            ...(anchorPos.placeBelow
              ? { top: "-7px", borderTopWidth: "1px", borderLeftWidth: "1px" }
              : { bottom: "-7px", borderBottomWidth: "1px", borderRightWidth: "1px" }),
          }}
        />
      )}
    </div>
  );
};
