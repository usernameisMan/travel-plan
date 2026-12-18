import { cn } from "@/lib/utils";

/** Same split as the trip detail pages, so content replaces it without the layout jumping. */
export function TripDetailSkeleton({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("w-full h-full flex flex-col overflow-hidden", className)}>
      <div className="flex-shrink-0 h-[57px] bg-paper border-b-[1.5px] border-dashed border-ink/15 px-4 flex items-center gap-3 animate-pulse">
        <div className="w-9 h-9 rounded-control bg-ink/[0.07]" />
        <div className="space-y-2">
          <div className="h-4 w-40 rounded-full bg-ink/10" />
          <div className="h-3 w-24 rounded-full bg-ink/[0.07]" />
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <div className="h-[55%] md:h-full w-full md:w-[420px] bg-paper md:border-r-[1.5px] md:border-dashed border-ink/15 p-4 space-y-3 overflow-hidden animate-pulse">
          <div className="flex gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-8 w-20 rounded-full border-[1.5px] border-dashed border-ink/20" />
            ))}
          </div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-card border-[1.5px] border-dashed border-ink/15 p-3 flex gap-3">
              <div className="w-6 h-6 rounded-full bg-peach/25" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded-full bg-ink/10" />
                <div className="h-3 w-full rounded-full bg-ink/[0.07]" />
              </div>
            </div>
          ))}
        </div>
        {/* Where the map will be: the bare cutting mat */}
        <div className="flex-1 j-mat" />
      </div>
    </div>
  );
}
