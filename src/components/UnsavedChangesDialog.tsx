"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { setLeaveGuard } from "@/lib/leaveGuard";
import { useLanguageStore } from "@/store/languageStore";

interface Props {
  /** True while there are edits that would be lost */
  active: boolean;
  saving?: boolean;
  /** Resolves to true once everything is saved */
  onSave: () => Promise<boolean>;
  /** Called right before leaving without saving */
  onDiscard: () => void;
}

/**
 * Asks before an in-app link or the browser back button drops unsaved edits.
 * Closing or reloading the tab is covered by `beforeunload`, which the app router never triggers.
 */
export function UnsavedChangesDialog({ active, saving = false, onSave, onDiscard }: Props) {
  const router = useRouter();
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [pending, setPending] = useState<{ href: string; viaHistory: boolean } | null>(null);
  const leavingRef = useRef(false);

  useEffect(() => {
    if (!active) return;
    leavingRef.current = false;

    const handleClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

      const url = new URL(link.href, window.location.href);
      // Other origins load a new document, so beforeunload asks there
      if (url.origin !== window.location.origin) return;
      const href = url.pathname + url.search;
      if (href === window.location.pathname + window.location.search) return;

      // next/link skips navigation when the click is already prevented; its own onClick still runs
      e.preventDefault();
      setPending({ href: href + url.hash, viaHistory: false });
    };

    const editorUrl = window.location.href;
    const editorState = window.history.state;
    const handlePopState = (e: PopStateEvent) => {
      if (leavingRef.current) return;
      const href = window.location.pathname + window.location.search + window.location.hash;
      // Keep the router from leaving, and put the editor back on top of the page we landed on
      e.stopImmediatePropagation();
      window.history.pushState(editorState, "", editorUrl);
      setPending({ href, viaHistory: true });
    };

    window.addEventListener("click", handleClick, true);
    setLeaveGuard(handlePopState);
    return () => {
      window.removeEventListener("click", handleClick, true);
      setLeaveGuard(null);
    };
  }, [active]);

  const discardAndLeave = () => {
    if (!pending) return;
    leavingRef.current = true;
    setPending(null);
    onDiscard();
    if (pending.viaHistory) window.history.back();
    else router.push(pending.href);
  };

  const saveAndLeave = async () => {
    if (!pending) return;
    const saved = await onSave();
    // The save itself reports what went wrong; stay here so nothing is lost
    if (!saved) return;
    leavingRef.current = true;
    setPending(null);
    router.push(pending.href);
  };

  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && !saving && setPending(null)}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{isZh ? "有未保存的修改" : "You have unsaved changes"}</DialogTitle>
          <DialogDescription>
            {isZh
              ? "选「不保存，离开」会丢掉刚才对路线的修改，这台设备上暂存的副本也会一起删除。"
              : "Leaving without saving drops your latest edits to this route and deletes the copy kept on this device."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          {/* Staying is the safest answer, so it is always offered */}
          <Button variant="ghost" disabled={saving} onClick={() => setPending(null)} className="sm:mr-auto">
            {isZh ? "继续编辑" : "Keep editing"}
          </Button>
          <Button
            variant="outline"
            disabled={saving}
            onClick={discardAndLeave}
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
          >
            {isZh ? "不保存，离开" : "Leave without saving"}
          </Button>
          {/* Focused first, so Enter never discards */}
          <Button
            autoFocus
            disabled={saving}
            onClick={saveAndLeave}
            className="bg-brand-600 hover:bg-brand-700 text-white border-0"
          >
            {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />}
            {isZh ? "保存并离开" : "Save and leave"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
