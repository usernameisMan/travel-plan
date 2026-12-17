import { BookOpen, CalendarClock, Infinity as InfinityIcon, type LucideIcon } from "lucide-react";
import type { PassType } from "@/lib/access";

/** One icon per code type, so every page that lists code types draws them the same way */
export const PASS_TYPE_ICONS: Record<PassType, LucideIcon> = {
  "1day": CalendarClock,
  permanent: InfinityIcon,
  creator_month: BookOpen,
};

/** The order code types are listed in */
export const PASS_TYPES: PassType[] = ["1day", "permanent", "creator_month"];
