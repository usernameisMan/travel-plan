"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { markers } from "../../../constant";
import Image from "next/image";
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
        "bg-white rounded-2xl shadow-xl border border-purple-100 overflow-hidden",
        "animate-in fade-in-0 zoom-in-95 duration-150",
        className
      )}
    >
      {/* Header + Clear Operation Hint */}
      <div className="border-b border-gray-100 px-3.5 py-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-gray-900 font-semibold text-sm">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-purple-600" aria-hidden="true" />
            <span>{isZh ? "选择标记类型" : "Choose Pin Category"}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5 leading-snug">
            {hintMode === "place-here"
              ? isZh
                ? "点选下方分类，立即在此位置添加地点"
                : "Tap a category to pin this exact spot"
              : isZh
              ? "第1步：选分类图标 → 第2步：点击地图放置"
              : "Step 1: Pick icon → Step 2: Tap map to place"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="tap-area w-7 h-7 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors flex-shrink-0"
            aria-label={isZh ? "关闭" : "Close"}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Clean 4-Column Labeled Icon Grid (never overflows or hides labels!) */}
      <div className="p-2.5 grid grid-cols-4 gap-1.5 max-h-[62vh] overflow-y-auto">
        {Array.isArray(markers) &&
          markers.map((marker) => {
            const displayName = isZh ? marker.zhName : marker.name;
            return (
              <button
                key={marker.fileName}
                type="button"
                onClick={() => onClickMenu(marker.fileName)}
                title={displayName}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 px-1.5 py-2 rounded-xl",
                  "bg-purple-50/50 hover:bg-purple-100/70 border border-purple-100/80 hover:border-purple-300",
                  "transition-all duration-150 active:scale-95 min-w-0"
                )}
              >
                <div className="w-8 h-8 rounded-lg bg-white border border-purple-100 flex items-center justify-center shadow-sm flex-shrink-0">
                  <Image
                    src={`/markers/resized/${marker.fileName}.png`}
                    alt={displayName}
                    width={22}
                    height={22}
                    className="object-contain"
                  />
                </div>
                <span className="text-[11px] font-medium text-gray-700 text-center truncate w-full leading-tight">
                  {displayName}
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
};

export default ToolsMenu;
