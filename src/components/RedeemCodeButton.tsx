"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RedeemDialog, takePendingRedeem, type RedeemTarget } from "@/components/RedeemDialog";
import { useLanguageStore } from "@/store/languageStore";
import { cn } from "@/lib/utils";

interface RedeemCodeButtonProps {
  /** Called after a code was accepted, so the page can show the new route */
  onRedeemed: () => void;
  className?: string;
}

/** Opens the shared RedeemDialog. Links made by getRedeemEntryHref open it on arrival. */
export function RedeemCodeButton({ onRedeemed, className }: RedeemCodeButtonProps) {
  const { isAuthenticated, isLoading } = useAuth0();
  const isZh = useLanguageStore((s) => s.language) === "zh";
  const [open, setOpen] = useState(false);
  const [initialCode, setInitialCode] = useState("");
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [guide, setGuide] = useState<RedeemTarget | null>(null);
  const resumedRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("redeem")) return;
    setInitialCode((params.get("code") || "").trim().toUpperCase());
    setOpen(true);
    // Reloading the page should not open the dialog again
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  // Finish a redemption started before signing in, here or from a locked route's preview
  useEffect(() => {
    if (isLoading || !isAuthenticated || resumedRef.current) return;
    resumedRef.current = true;
    const pending = takePendingRedeem();
    if (!pending) return;
    // Only the route id survives the login; the dialog title stays generic
    setGuide(pending.guideId ? { id: pending.guideId, name: "" } : null);
    setInitialCode(pending.code);
    setAutoSubmit(true);
    setOpen(true);
  }, [isLoading, isAuthenticated]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setGuide(null);
          setInitialCode("");
          setAutoSubmit(false);
          setOpen(true);
        }}
        className={cn("rounded-xl h-11 px-4 font-semibold bg-white border-brand-200 text-brand-700 hover:bg-brand-50 shrink-0", className)}
      >
        <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
        {isZh ? "兑换分享码" : "Redeem a code"}
      </Button>

      <RedeemDialog
        open={open}
        onOpenChange={setOpen}
        guide={guide}
        initialCode={initialCode}
        autoSubmit={autoSubmit}
        onRedeemed={() => onRedeemed()}
      />
    </>
  );
}
