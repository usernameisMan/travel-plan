"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { PlaceTypePicker } from "@/components/PlaceTypePicker";
import { useLanguageStore } from "@/store/languageStore";
import { X, MapPin, ListChecks, ChevronRight } from "lucide-react";

interface Props {
  className?: string;
  onClickMenu?: (fileName: string) => void;
  onClose?: () => void;
  /** "select-then-tap" = opened from '+' button; "place-here" = opened from right-click / long-press on map */
  hintMode?: "select-then-tap" | "place-here";
  /** Another way to add a place: pick one of the user's quick pins */
  onOpenQuickPins?: () => void;
}

const ToolsMenu: React.FC<Props> = ({
  className,
  onClickMenu = () => {},
  onClose,
  hintMode = "select-then-tap",
  onOpenQuickPins,
}) => {
  const { language } = useLanguageStore();
  const isZh = language === "zh";

  return (
    <div
      className={cn(
        // A sheet of paper with an ink line, like the other menus floating on the map (DESIGN.md "地图")
        "j-paper rounded-card border-[1.5px] border-ink shadow-lift overflow-hidden",
        "animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none",
        className
      )}
    >
      {/* Header + Clear Operation Hint */}
      <div className="border-b-[1.5px] border-dashed border-ink/20 px-3.5 py-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-ink font-bold text-sm">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-peach-deep" aria-hidden="true" />
            <span>{isZh ? "选择地点类型" : "Choose a place type"}</span>
          </div>
          <p className="text-xs text-ink-muted mt-0.5 leading-snug">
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
            className="w-11 h-11 -mr-2 -mt-2 rounded-card text-ink-muted hover:text-ink hover:bg-butter/[0.22] flex items-center justify-center transition-colors flex-shrink-0 focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
            aria-label={isZh ? "关闭" : "Close"}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="p-2.5 max-h-[62vh] overflow-y-auto">
        <PlaceTypePicker language={language} onSelect={onClickMenu} />
      </div>

      {onOpenQuickPins && (
        <button
          type="button"
          onClick={onOpenQuickPins}
          className="flex min-h-[48px] w-full items-center gap-2 border-t-[1.5px] border-dashed border-ink/20 px-3.5 text-left text-sm font-medium text-ink hover:bg-butter/[0.22] transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
        >
          <ListChecks className="h-4 w-4 flex-shrink-0 text-ink-soft" aria-hidden="true" />
          <span className="flex-1">{isZh ? "从快捷标记添加" : "Add from quick pins"}</span>
          <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default ToolsMenu;
