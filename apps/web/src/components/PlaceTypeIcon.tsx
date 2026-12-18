import React from "react";
import { markerSvg } from "@/lib/placeTypes";
import { cn } from "@/lib/utils";

interface Props {
  type?: string | null;
  size?: number;
  className?: string;
}

/** The rubber-stamp map marker of a Place Type (same SVG as on the map), for pickers and lists */
export default function PlaceTypeIcon({ type, size = 32, className }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block flex-shrink-0", className)}
      style={{ width: size, height: size }}
      // markerSvg builds its markup only from constants
      dangerouslySetInnerHTML={{ __html: markerSvg(type, size) }}
    />
  );
}

/** A Place Type name that may wrap after "/" (e.g. "Camping/Hotel"), for narrow picker cells */
export function PlaceTypeName({ name }: { name: string }) {
  const parts = name.split("/");
  return (
    <>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 && (
            <>
              /<wbr />
            </>
          )}
          {part}
        </React.Fragment>
      ))}
    </>
  );
}
