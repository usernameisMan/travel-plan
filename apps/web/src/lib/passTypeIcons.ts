import { BookOpen, CalendarClock, CalendarDays, Infinity as InfinityIcon, type LucideIcon } from "lucide-react";
import { MINTABLE_PASS_TYPES, type PassType } from "@/lib/access";

/** One icon per code type, so every page that lists code types draws them the same way */
export const PASS_TYPE_ICONS: Record<PassType, LucideIcon> = {
  "7day": CalendarDays,
  "1day": CalendarClock,
  permanent: InfinityIcon,
  creator_month: BookOpen,
};

/** The code types offered anywhere codes are listed: only the ones that can still be created */
export const PASS_TYPES: PassType[] = MINTABLE_PASS_TYPES;
