import type { TransitStep } from "@/components/traveTracks";

export type TravelProfile = "driving" | "walking" | "cycling" | "transit";

export interface ViewerStop {
  id: string;
  title: string;
  description?: string;
  type: string;
  lng: number;
  lat: number;
}

export interface ViewerDay {
  id?: string;
  /** The creator's own name for the day; may be empty or just "第1天" */
  name: string;
  description?: string;
  stops: ViewerStop[];
}

/** One leg between two stops of a day, or a whole day drawn in one request (overview) */
export interface ViewerLeg {
  dayIndex: number;
  /** Index of the stop the leg starts at; -1 for a whole-day leg */
  fromIndex: number;
  distance: number;
  duration: number;
  /** The mode the leg was actually routed with */
  mode: string;
  summary?: string;
  cost?: number | null;
  steps?: TransitStep[];
  /** Transit was not available here, so a reference path in another mode is drawn dashed */
  fallback?: boolean;
}

/** -1 is the overview of all days */
export const OVERVIEW = -1;
