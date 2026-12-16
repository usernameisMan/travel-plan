import { Bike, Bus, Car, Footprints, TrainFront, TramFront, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  driving: Car,
  walking: Footprints,
  walk: Footprints,
  cycling: Bike,
  transit: Bus,
  bus: Bus,
  subway: TramFront,
  railway: TrainFront,
};

/** One icon set for travel modes and transit steps. Decorative: the label always sits beside it. */
export function TravelModeIcon({ mode, className }: { mode?: string; className?: string }) {
  const Icon = ICONS[mode || "driving"] || Car;
  return <Icon aria-hidden="true" className={cn("w-3.5 h-3.5 flex-shrink-0", className)} />;
}
