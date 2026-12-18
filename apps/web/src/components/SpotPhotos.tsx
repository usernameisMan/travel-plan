"use client";

import React, { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Camera, ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

interface GalleryProps {
  photos: string[];
  title: string;
}

/** Photos of a stop. Pressing one opens it full screen, uncropped. */
export function SpotPhotoGallery({ photos, title }: GalleryProps) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  // Kept by address, so a photo that failed never hides the next stop's photos
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const markFailed = (src: string) => setFailed((prev) => ({ ...prev, [src]: true }));

  const count = photos.length;
  const step = (delta: number) =>
    setOpenIndex((index) => (index === null ? null : (index + delta + count) % count));

  const photosKey = photos.join("\n");
  useEffect(() => setOpenIndex(null), [photosKey]);

  const current = openIndex === null ? undefined : photos[openIndex];
  const photoLabel = (index: number) => (isZh ? `${title} 照片 ${index + 1}` : `${title}, photo ${index + 1}`);

  return (
    <>
      <div className="flex gap-1.5 overflow-x-auto bg-paper-warm p-1.5 snap-x border-b-[1.5px] border-dashed border-ink/20">
        {photos.map((src, index) => (
          <button
            key={`${index}-${src}`}
            type="button"
            onClick={() => setOpenIndex(index)}
            aria-label={isZh ? `放大查看${photoLabel(index)}` : `View ${photoLabel(index)}`}
            className={cn(
              "h-28 md:h-36 rounded-cover overflow-hidden snap-center flex-shrink-0 bg-mat focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep",
              count === 1 ? "w-full" : "w-56"
            )}
          >
            {failed[src] ? (
              <span className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-ink-soft">
                <ImageOff className="w-5 h-5" aria-hidden="true" />
                {isZh ? "照片加载失败" : "Photo could not be loaded"}
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt={photoLabel(index)}
                className="w-full h-full object-cover"
                onError={() => markFailed(src)}
              />
            )}
          </button>
        ))}
      </div>

      <DialogPrimitive.Root open={Boolean(current)} onOpenChange={(open) => !open && setOpenIndex(null)}>
        <DialogPortal>
          <DialogOverlay className="bg-[rgba(30,28,26,0.92)]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            onKeyDown={(e) => {
              if (count < 2) return;
              if (e.key === "ArrowLeft") step(-1);
              if (e.key === "ArrowRight") step(1);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center focus:outline-none"
            onClick={(e) => e.target === e.currentTarget && setOpenIndex(null)}
          >
            <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
            {current &&
              (failed[current] ? (
                <div className="text-center text-sm text-paper space-y-3 px-6">
                  <ImageOff className="w-8 h-8 mx-auto" aria-hidden="true" />
                  <p>{isZh ? "照片加载失败" : "Photo could not be loaded"}</p>
                  <button
                    type="button"
                    onClick={() => setFailed((prev) => ({ ...prev, [current]: false }))}
                    className="j-btn j-btn-paper"
                  >
                    {isZh ? "重试" : "Try again"}
                  </button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={current}
                  src={current}
                  alt={photoLabel(openIndex ?? 0)}
                  className="max-w-full max-h-full object-contain"
                  onError={() => markFailed(current)}
                />
              ))}

            <DialogPrimitive.Close
              aria-label={isZh ? "关闭" : "Close"}
              className="absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] w-11 h-11 rounded-full border-2 border-ink bg-paper text-ink hover:bg-butter flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky"
            >
              <X className="w-5 h-5" />
            </DialogPrimitive.Close>

            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label={isZh ? "上一张" : "Previous photo"}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border-2 border-ink bg-paper text-ink hover:bg-butter flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label={isZh ? "下一张" : "Next photo"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border-2 border-ink bg-paper text-ink hover:bg-butter flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
                <p
                  aria-live="polite"
                  className="absolute bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 rounded-full border-[1.5px] border-ink bg-paper px-3 py-1 font-round text-sm font-semibold text-ink tabular-nums"
                >
                  {(openIndex ?? 0) + 1} / {count}
                </p>
              </>
            )}
          </DialogPrimitive.Content>
        </DialogPortal>
      </DialogPrimitive.Root>
    </>
  );
}

/** Tells in a stop list that the stop has photos. */
export function PhotoCount({ count, className }: { count?: number; className?: string }) {
  const { language } = useLanguageStore();
  if (!count) return null;
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-micro font-semibold text-sky-deep flex-shrink-0", className)}
    >
      <Camera className="w-3 h-3" aria-hidden="true" />
      {language === "zh" ? `${count} 张` : count}
      {language !== "zh" && <span className="sr-only">{count === 1 ? "photo" : "photos"}</span>}
    </span>
  );
}
