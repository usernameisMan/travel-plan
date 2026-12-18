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
import PlaceTypeIcon from "@/components/PlaceTypeIcon";
import { Pencil, Trash2, ArrowRightLeft, Ticket, Clock, DoorOpen, MoreHorizontal } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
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
  const [menuOpen, setMenuOpen] = useState(false);
  // Fixed position, so the menu is never clipped by the scrolling list and flips up near the bottom
  const [menuPos, setMenuPos] = useState<{ right: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen || !menuButtonRef.current) {
      setMenuPos(null);
      return;
    }
    const rect = menuButtonRef.current.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - rect.right);
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const wanted = menuRef.current?.scrollHeight || 220;
    setMenuPos(
      below >= Math.min(wanted, 220) || below >= above
        ? { right, top: rect.bottom + 4, maxHeight: below - 4 }
        : { right, bottom: window.innerHeight - rect.top + 4, maxHeight: above - 4 }
    );
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      close();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    // The list scrolling under a fixed menu would detach it from its card; scrolling the menu itself is fine
    const handleScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      close();
    };
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [menuOpen]);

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

  // Focus moves into the menu once it is placed (it stays hidden until then)
  useEffect(() => {
    if (menuOpen && menuPos) menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [menuOpen, menuPos]);

  const runMenuAction = (action?: () => void) => {
    setMenuOpen(false);
    action?.();
  };

  const menuItemClass =
    "w-full flex items-center gap-2 text-left px-3 min-h-11 md:min-h-9 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:bg-brand-50 transition-colors";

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
              {/* Keyboard entry point; the click bubbles to the card. Two lines, so long names stay readable */}
              <button
                type="button"
                className="block w-full text-left font-semibold text-sm leading-snug text-gray-900 line-clamp-2 break-words rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {title}
              </button>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mt-1">
                <PlaceTypeIcon type={type} size={16} />
                {categoryLabel}
              </span>
            </CardTitle>
          </div>
          {/* All actions behind one button, so the name gets the width */}
          <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={language === "zh" ? `「${title}」的操作` : `Actions for "${title}"`}
              className="tap-area -my-1.5 -mr-1.5 h-11 w-11 md:h-8 md:w-8 md:my-0 md:mr-0 flex items-center justify-center rounded-lg text-gray-500 hover:text-brand-700 hover:bg-brand-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
            {/* Portaled to body: the card's active:scale transform would otherwise become the fixed
                menu's containing block on touch press, moving it out of view so items can't be tapped */}
            {menuOpen && createPortal(
              <div
                ref={menuRef}
                role="menu"
                className="fixed z-[60] w-48 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
                style={{
                  right: menuPos?.right ?? 8,
                  top: menuPos?.top,
                  bottom: menuPos?.bottom,
                  maxHeight: menuPos?.maxHeight,
                  visibility: menuPos ? "visible" : "hidden",
                }}
              >
                {onEdit && (
                  <button type="button" role="menuitem" onClick={() => runMenuAction(onEdit)} className={menuItemClass}>
                    <Pencil className="h-4 w-4 text-gray-500" aria-hidden="true" />
                    {t.edit}
                  </button>
                )}
                {onMoveToDay && dayLabels.length > 1 && (
                  <>
                    <p className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-medium text-gray-500">
                      <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      {language === "zh" ? "移到另一天" : "Move to another day"}
                    </p>
                    {dayLabels.map((label, idx) =>
                      idx === currentDayIndex ? null : (
                        <button
                          key={idx}
                          type="button"
                          role="menuitem"
                          onClick={() => runMenuAction(() => onMoveToDay(idx))}
                          className={cn(menuItemClass, "pl-8")}
                        >
                          <span className="truncate">{label}</span>
                        </button>
                      )
                    )}
                  </>
                )}
                <div className="my-1 border-t border-gray-100" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runMenuAction(onDelete)}
                  className={cn(menuItemClass, "text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:bg-red-50")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t.delete}
                </button>
              </div>,
              document.body
            )}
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
              <span className="inline-flex items-center gap-1 text-micro font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-1.5 py-0.5 max-w-[160px] truncate">
                <Ticket className="w-3 h-3 flex-shrink-0 text-brand-600" aria-hidden="true" />
                {meta.ticket}
              </span>
            )}
            {meta.duration && (
              <span className="inline-flex items-center gap-1 text-micro font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-1.5 py-0.5 max-w-[130px] truncate">
                <Clock className="w-3 h-3 flex-shrink-0 text-brand-600" aria-hidden="true" />
                {meta.duration}
              </span>
            )}
            {meta.entrance && (
              <span className="inline-flex items-center gap-1 text-micro font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-1.5 py-0.5 max-w-[150px] truncate">
                <DoorOpen className="w-3 h-3 flex-shrink-0 text-brand-600" aria-hidden="true" />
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
