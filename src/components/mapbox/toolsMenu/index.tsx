"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { markers } from "../../../constant";
import { COMMON_PLACE_TYPE_COUNT } from "@/lib/placeTypes";
import PlaceTypeIcon, { PlaceTypeName } from "@/components/PlaceTypeIcon";
import { useLanguageStore } from "@/store/languageStore";
import { X, MapPin } from "lucide-react";

interface Props {
  className?: string;
  onClickMenu?: (fileName: string) => void;
  onClose?: () => void;
  /** "select-then-tap" = opened from '+' button; "place-here" = opened from right-click / long-press on map */
  hintMode?: "select-then-tap" | "place-here";
}

const ToolsMenu: React.FC<Props> = ({
  className,
  onClickMenu = () => {},
  onClose,
  hintMode = "select-then-tap",
}) => {
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  return (
    <div
      className={cn(
        "bg-white rounded-2xl shadow-xl border border-brand-100 overflow-hidden",
        "animate-in fade-in-0 zoom-in-95 duration-150",
        className
      )}
    >
      {/* Header + Clear Operation Hint */}
      <div className="border-b border-gray-100 px-3.5 py-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-gray-900 font-semibold text-sm">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-brand-600" aria-hidden="true" />
            <span>{isZh ? "选择地点类型" : "Choose a place type"}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5 leading-snug">
            {hintMode === "place-here"
              ? isZh
                ? "选一个类型，就在这里加地点"
                : "Pick a type to add a place right here"
              : isZh
              ? "选好类型后点地图落点，也可以直接长按地图"
              : "Pick a type, then tap the map. You can also long-press the map"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 -mr-2 -mt-2 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors flex-shrink-0"
            aria-label={isZh ? "关闭" : "Close"}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="p-2.5 max-h-[62vh] overflow-y-auto space-y-2">
        {[markers.slice(0, COMMON_PLACE_TYPE_COUNT), markers.slice(COMMON_PLACE_TYPE_COUNT)].map((group, gi) => (
          <div key={gi}>
            {gi === 1 && (
              <p className="px-1 pb-1.5 text-xs font-medium text-gray-500">{isZh ? "其他类型" : "More types"}</p>
            )}
            {/* 3 columns: 4 leaves too little room for the longest English names, which may wrap to two lines */}
            <div className="grid grid-cols-3 gap-1.5">
              {group.map((marker) => {
                const displayName = isZh ? marker.zhName : marker.name;
                return (
                  <button
                    key={marker.fileName}
                    type="button"
                    onClick={() => onClickMenu(marker.fileName)}
                    title={displayName}
                    className={cn(
                      "flex min-h-[64px] flex-col items-center justify-start gap-1 px-1.5 py-2 rounded-xl min-w-0",
                      gi === 0
                        ? "bg-brand-50/60 border border-brand-100 hover:border-brand-300 hover:bg-brand-100/70"
                        : "border border-gray-100 hover:border-brand-200 hover:bg-brand-50/60",
                      "transition-colors duration-150"
                    )}
                  >
                    <PlaceTypeIcon type={marker.fileName} size={gi === 0 ? 30 : 26} />
                    <span className="text-[11px] font-medium text-gray-700 text-center w-full leading-tight line-clamp-2 break-words">
                      <PlaceTypeName name={displayName} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ToolsMenu;
