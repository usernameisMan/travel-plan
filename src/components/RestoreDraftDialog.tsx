"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TripDraft } from "@/lib/tripDraft";
import { useLanguageStore } from "@/store/languageStore";

interface Props {
  draft: TripDraft | null;
  /** The trip was saved again, for example on another device, after these edits began */
  savedSince: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}

/** Offers edits that were never saved. It stays open until one version is chosen, so neither is lost by accident. */
export function RestoreDraftDialog({ draft, savedSince, onRestore, onDiscard }: Props) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const stops = draft?.days.reduce((sum, day) => sum + (day.markers?.length || 0), 0) ?? 0;
  const time = draft
    ? new Date(draft.savedAt).toLocaleString(isZh ? "zh-CN" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <Dialog open={draft !== null}>
      <DialogContent
        className="sm:max-w-[420px] [&>button:last-child]:hidden"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{isZh ? "恢复上次没保存的修改？" : "Restore your unsaved edits?"}</DialogTitle>
          <DialogDescription>
            {isZh
              ? `${time} 的修改还没保存，共 ${draft?.days.length ?? 0} 天、${stops} 个地点。`
              : `Edits from ${time} were never saved: ${draft?.days.length ?? 0} day(s), ${stops} stop(s).`}
            {savedSince &&
              (isZh
                ? "这个行程之后又保存过，恢复后再保存会覆盖较新的内容。"
                : " The trip was saved again after that, so saving the restored edits replaces the newer version.")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onDiscard} className="text-red-600 hover:text-red-700 hover:bg-red-50">
            {isZh ? "丢弃" : "Discard"}
          </Button>
          <Button autoFocus onClick={onRestore} className="bg-brand-600 hover:bg-brand-700 text-white border-0">
            {isZh ? "恢复修改" : "Restore edits"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
