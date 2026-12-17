import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Track from "./Track";
import { GripVertical } from "lucide-react";
import { useLanguageStore } from "@/store/languageStore";

interface SortableTrackProps {
  id: string;
  step: number;
  dayColor?: string;
  isActive?: boolean;
  dayLabels?: string[];
  currentDayIndex?: number;
  track: any;
  onDelete: () => void;
  onEdit?: () => void;
  onMoveToDay?: (targetDayIndex: number) => void;
  onSelect?: () => void;
  onHover?: (hovering: boolean) => void;
}

export function SortableTrack({
  id,
  step,
  dayColor,
  isActive,
  dayLabels,
  currentDayIndex,
  track,
  onDelete,
  onEdit,
  onMoveToDay,
  onSelect,
  onHover,
}: SortableTrackProps) {
  const isZh = useLanguageStore((state) => state.language) === "zh";
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    transition: {
      duration: 150,
      easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
    },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  } as const;

  return (
    <div
      id={`stop-card-${step}`}
      ref={setNodeRef}
      style={style}
      className={`relative group ${isDragging ? 'shadow-xl shadow-brand-500/20 opacity-60 scale-[1.02] z-10' : ''} transition-shadow duration-200`}
    >
      <div className="flex items-stretch gap-1">
        <div
          {...attributes}
          {...listeners}
          className="flex items-center justify-center w-10 min-h-[44px] touch-none cursor-grab active:cursor-grabbing rounded-xl hover:bg-gray-100 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={isZh ? "拖动调整顺序" : "Drag to reorder"}
        >
          <GripVertical className="h-4 w-4 text-gray-500" />
        </div>
        <div className="flex-1 min-w-0">
          <Track
            track={track}
            step={step}
            dayColor={dayColor}
            isActive={isActive}
            dayLabels={dayLabels}
            currentDayIndex={currentDayIndex}
            onDelete={onDelete}
            onEdit={onEdit}
            onMoveToDay={onMoveToDay}
            onSelect={onSelect}
            onHover={onHover}
          />
        </div>
      </div>
    </div>
  );
} 