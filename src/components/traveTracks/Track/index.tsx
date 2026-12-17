'use client';

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BRAND_HEX } from "@/lib/dayColors";
import { cn } from "@/lib/utils";
import { getMarkerLabel } from "../../../constant";
import { Button } from "@/components/ui/button";
import PlaceTypeIcon from "@/components/PlaceTypeIcon";
import { Pencil, Trash2, ArrowRightLeft, Ticket, Clock, DoorOpen } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { useMapStore } from "@/app/store/mapStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";

interface Props {
  track: Track;
  step: number;
  dayColor?: string;
  isActive?: boolean;
  dayLabels?: string[];
  currentDayIndex?: number;
  onDelete?: () => void;
  onEdit?: () => void;
  onMoveToDay?: (targetDayIndex: number) => void;
  onSelect?: () => void;
  onHover?: (hovering: boolean) => void;
}

export interface Location {
  lng: string;
  lat: string;
}

export interface Track {
  id: string;
  title: string;
  description: string;
  imgs: string[];
  refUrls: string[];
  type: string;
  location: Location;
}

export interface DayTrack {
  id?: string;
  day: string;
  dayText: string;
  description: string;
  markers: Track[];
}

const Track: React.FC<Props> = ({
  step,
  dayColor = BRAND_HEX,
  isActive = false,
  dayLabels = [],
  currentDayIndex = 0,
  onDelete,
  onEdit,
  onMoveToDay,
  onSelect,
  onHover,
  ...props
}) => {
  const { type, location, title, description } = props.track;
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const moveMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMoveMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
        setShowMoveMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showMoveMenu]);

  const { lng, lat } = location;
  const categoryLabel = getMarkerLabel(type, language);
  const meta = parseMarkerDescription(description);
  const mapInstance = useMapStore((state) => state.mapboxInstance);

  const onClick = () => {
    onSelect?.();
    if (mapInstance && lng && lat) {
      const isMobileView = typeof window !== "undefined" && window.innerWidth < 768;
      mapInstance.flyTo({
        center: [parseFloat(lng), parseFloat(lat)],
        zoom: 15,
        padding: isMobileView
          ? { top: 64, bottom: Math.round(window.innerHeight * 0.54), left: 28, right: 28 }
          : { top: 60, bottom: 60, left: 60, right: 60 },
        duration: 800,
      });
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete?.();
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit?.();
  };

  return (
    <Card
      className={cn(
        "w-full cursor-pointer border transition-all duration-200 bg-white",
        isActive
          ? "border-brand-400 ring-2 ring-brand-200/80 shadow-md shadow-brand-500/10"
          : "border-gray-100 hover:border-brand-300 hover:shadow-md hover:shadow-brand-500/10",
        "active:scale-[0.99]"
      )}
      onClick={onClick}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
    >
      <CardHeader className="p-3">
        <div className="flex justify-between items-start gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <div
              className="w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm"
              style={{ backgroundColor: dayColor }}
            >
              {step + 1}
            </div>
            <CardTitle className="flex-1 min-w-0">
              {/* Keyboard entry point; the click bubbles to the card */}
              <button
                type="button"
                className="block w-full text-left font-semibold text-sm text-gray-900 truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {title}
              </button>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mt-1">
                <PlaceTypeIcon type={type} size={16} />
                {categoryLabel}
              </span>
            </CardTitle>
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {onMoveToDay && dayLabels.length > 1 && (
              <div className="relative" ref={moveMenuRef}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="w-auto h-11 -my-1.5 px-2 md:h-8 md:my-0 rounded-lg text-xs font-medium text-gray-600 hover:text-brand-700 hover:bg-brand-50 transition-colors gap-1"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowMoveMenu((v) => !v);
                  }}
                  title={language === "zh" ? "移动到其他天" : "Move to another day"}
                  aria-label={language === "zh" ? "移动到其他天" : "Move to another day"}
                  aria-expanded={showMoveMenu}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{language === "zh" ? "换天" : "Day"}</span>
                </Button>
                {showMoveMenu && (
                  <div
                    className="absolute right-0 mt-1 w-36 bg-white rounded-xl shadow-xl border border-brand-100 py-1 z-50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="px-2.5 py-1 text-[11px] font-medium text-gray-500">
                      {language === "zh" ? "移动到…" : "Move to…"}
                    </p>
                    {dayLabels.map((label, idx) => {
                      if (idx === currentDayIndex) return null;
                      return (
                        <button
                          key={idx}
                          onClick={() => {
                            setShowMoveMenu(false);
                            onMoveToDay(idx);
                          }}
                          className="w-full text-left px-2.5 max-md:min-h-11 py-1.5 text-xs text-gray-700 hover:bg-brand-50 hover:text-brand-700 truncate transition-colors"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {onEdit && (
              <Button
                variant="ghost"
                size="icon"
                className="w-10 h-11 -my-1.5 md:w-8 md:h-8 md:my-0 rounded-lg text-gray-500 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                onClick={handleEdit}
                aria-label={t.edit}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="w-10 h-11 -my-1.5 md:w-8 md:h-8 md:my-0 rounded-lg text-gray-500 hover:text-red-500 hover:bg-red-50 transition-colors"
              onClick={handleDelete}
              aria-label={t.delete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        {meta.summary && (
          <CardDescription className="line-clamp-2 mt-1.5 pl-8 text-xs text-gray-500">
            {meta.summary}
          </CardDescription>
        )}
        {(meta.ticket || meta.duration || meta.entrance) && (
          <div className="flex flex-wrap gap-1 mt-1.5 pl-8">
            {meta.ticket && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-pink-700 bg-pink-50 border border-pink-100 rounded-md px-1.5 py-0.5 max-w-[160px] truncate">
                <Ticket className="w-3 h-3 flex-shrink-0" />
                {meta.ticket}
              </span>
            )}
            {meta.duration && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-1.5 py-0.5 max-w-[130px] truncate">
                <Clock className="w-3 h-3 flex-shrink-0" />
                {meta.duration}
              </span>
            )}
            {meta.entrance && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 bg-sky-50 border border-sky-100 rounded-md px-1.5 py-0.5 max-w-[150px] truncate">
                <DoorOpen className="w-3 h-3 flex-shrink-0" />
                {meta.entrance}
              </span>
            )}
          </div>
        )}
      </CardHeader>
    </Card>
  );
};

export default Track;
