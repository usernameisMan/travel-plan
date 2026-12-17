"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import PlaceTypeIcon, { PlaceTypeName } from "@/components/PlaceTypeIcon";
import {
  COMMON_PLACE_TYPE_COUNT,
  PLACE_TYPES,
  readRecentPlaceTypes,
  recordRecentPlaceType,
} from "@/lib/placeTypes";
import { cn } from "@/lib/utils";

interface Props {
  /** Selected type key, shown as pressed */
  value?: string;
  onSelect: (key: string) => void;
  language: string;
  className?: string;
}

/**
 * The one Place Type picker (map add menu and the place dialog): the six common types, then the
 * ones this device used lately, with the rest folded away so thirteen choices never show at once.
 */
export function PlaceTypePicker({ value, onSelect, language, className }: Props) {
  const isZh = language === "zh";
  const [recent, setRecent] = useState<string[]>([]);
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    setRecent(readRecentPlaceTypes());
  }, []);

  const common = PLACE_TYPES.slice(0, COMMON_PLACE_TYPE_COUNT);
  const rest = PLACE_TYPES.slice(COMMON_PLACE_TYPE_COUNT);
  // A selected or recently used type from the folded group stays in view
  const lifted = rest.filter((type) => recent.includes(type.key) || type.key === value);
  const folded = rest.filter((type) => !lifted.includes(type));

  const pick = (key: string) => {
    recordRecentPlaceType(key);
    onSelect(key);
  };

  const cell = (type: (typeof PLACE_TYPES)[number]) => {
    const selected = value === type.key;
    const name = isZh ? type.zhName : type.name;
    return (
      <button
        key={type.key}
        type="button"
        onClick={() => pick(type.key)}
        aria-pressed={value !== undefined ? selected : undefined}
        title={name}
        className={cn(
          "flex min-h-[64px] min-w-0 flex-col items-center justify-start gap-1 rounded-xl border px-1.5 py-2 transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
          selected
            ? "border-brand-600 bg-brand-50"
            : "border-gray-200 bg-white hover:border-brand-300 hover:bg-brand-50/60"
        )}
      >
        <PlaceTypeIcon type={type.key} size={28} />
        <span className="w-full break-words text-center text-[11px] font-medium leading-tight text-gray-700 line-clamp-2">
          <PlaceTypeName name={name} />
        </span>
      </button>
    );
  };

  return (
    <div className={cn("space-y-2", className)}>
      {/* 3 columns: 4 leaves too little room for the longest English names */}
      <div className="grid grid-cols-3 gap-1.5">{common.map(cell)}</div>

      {lifted.length > 0 && (
        <div>
          <p className="px-1 pb-1.5 text-xs font-medium text-gray-500">{isZh ? "最近用过" : "Recently used"}</p>
          <div className="grid grid-cols-3 gap-1.5">{lifted.map(cell)}</div>
        </div>
      )}

      {folded.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className="flex min-h-[40px] w-full items-center justify-between rounded-lg px-1 text-xs font-medium text-gray-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <span>{isZh ? `更多类型（${folded.length}）` : `More types (${folded.length})`}</span>
            <ChevronDown className={cn("h-4 w-4 transition-transform", showMore && "rotate-180")} aria-hidden="true" />
          </button>
          {showMore && <div className="mt-1 grid grid-cols-3 gap-1.5">{folded.map(cell)}</div>}
        </div>
      )}
    </div>
  );
}
