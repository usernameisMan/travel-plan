import { cn } from "@/lib/utils";

/** Same split as the trip detail pages, so content replaces it without the layout jumping. */
export function TripDetailSkeleton({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("w-full h-full flex flex-col bg-gray-50 overflow-hidden", className)}>
      <div className="flex-shrink-0 h-[57px] bg-white border-b border-gray-200 px-4 flex items-center gap-3 animate-pulse">
        <div className="w-9 h-9 rounded-xl bg-gray-100" />
        <div className="space-y-2">
          <div className="h-4 w-40 rounded bg-gray-200" />
          <div className="h-3 w-24 rounded bg-gray-100" />
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <div className="h-[55%] md:h-full w-full md:w-[420px] bg-white md:border-r border-gray-200 p-4 space-y-3 overflow-hidden animate-pulse">
          <div className="flex gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-8 w-20 rounded-xl bg-gray-100" />
            ))}
          </div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-xl border border-gray-100 p-3 flex gap-3">
              <div className="w-6 h-6 rounded-full bg-purple-100" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-gray-200" />
                <div className="h-3 w-full rounded bg-gray-100" />
              </div>
            </div>
          ))}
        </div>
        <div className="flex-1 bg-[#eceaf1]" />
      </div>
    </div>
  );
}
