"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** "creating": waiting for the backend to create the order; "opening": redirecting to the payment page */
export type CheckoutStage = "creating" | "opening";

/**
 * Checkout progress state. Going back from the payment page can restore this page from the
 * back/forward cache with the dialog still open, so it is reset then.
 */
export function useCheckoutStage() {
  const [stage, setStage] = useState<CheckoutStage | null>(null);
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) setStage(null);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return [stage, setStage] as const;
}

/** After this long without an answer, add a line saying it is still working */
const SLOW_HINT_MS = 8000;

/**
 * Step-by-step progress while a checkout is created and opened. Creem is reached from servers
 * outside China, so this can take a while; the dialog keeps the buyer from clicking away.
 * `provider` only changes the note: Chinese pages may pay with Alipay instead of Creem; null means
 * not known yet (the backend picks it), which shows a neutral note.
 */
export function CheckoutProgress({
  stage,
  isZh,
  provider = "creem",
}: {
  stage: CheckoutStage | null;
  isZh: boolean;
  provider?: "creem" | "alipay" | null;
}) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (!stage) return;
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  const created = stage === "opening";
  const steps = [
    {
      key: "create",
      done: created,
      active: !created,
      label: created
        ? isZh
          ? "安全支付订单已创建"
          : "Secure order created"
        : isZh
        ? "正在创建安全支付订单"
        : "Creating a secure order",
    },
    {
      key: "open",
      done: false,
      active: created,
      label: isZh ? "正在打开安全支付页面…" : "Opening the secure payment page…",
    },
  ];

  return (
    <Dialog open={stage !== null}>
      <DialogContent
        // Closing would not stop the request, so the page would still jump to checkout
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-sm [&>button]:hidden"
        aria-busy="true"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-mint-deep flex-shrink-0" aria-hidden="true" />
          <DialogTitle className="font-display font-normal text-xl tracking-[0.03em] text-ink">
            {isZh ? "正在前往支付" : "Heading to checkout"}
          </DialogTitle>
        </div>

        <ol className="space-y-3" aria-live="polite">
          {steps.map((step) => {
            const active = !step.done && step.active;
            const waiting = !step.done && !active;
            return (
              <li key={step.key} className={cn("flex items-center gap-3 text-sm", waiting ? "text-ink-muted" : "text-ink")}>
                {step.done ? (
                  <CheckCircle2 className="w-5 h-5 text-mint-deep flex-shrink-0" aria-hidden="true" />
                ) : active ? (
                  <Loader2 className="w-5 h-5 text-peach-deep animate-spin motion-reduce:animate-none flex-shrink-0" aria-hidden="true" />
                ) : (
                  <span className="w-5 h-5 rounded-full border-[1.5px] border-dashed border-ink/40 flex-shrink-0" aria-hidden="true" />
                )}
                <span className={cn(step.done && "text-ink-soft", active && "font-semibold")}>{step.label}</span>
              </li>
            );
          })}
        </ol>

        <DialogDescription className="text-xs leading-relaxed text-ink-muted">
          {provider === null
            ? isZh
              ? "正在连接支付服务，可能需要十几秒，请不要关闭页面。"
              : "Connecting to the payment service. This can take a few seconds; please keep this page open."
            : provider === "alipay"
            ? isZh
              ? "正在打开支付宝付款页面，请不要关闭页面。"
              : "Opening the Alipay payment page. Please keep this page open."
            : isZh
            ? "支付页面由海外支付服务商 Creem 提供，受网络环境影响可能需要十几秒，请耐心等待，不要关闭页面。网络较慢时，可尝试切换到更稳定的网络。"
            : "The payment page is provided by Creem and can take a few seconds to load depending on your network. Please keep this page open."}
        </DialogDescription>
        {slow && (
          // Warning: butter-deep line on a butter wash, written in ink (light inks never carry text)
          <p className="rounded-card border-[1.5px] border-butter-deep bg-butter/25 px-3 py-2 text-xs font-medium text-ink" role="status">
            {isZh ? "仍在连接支付服务，请再稍等一下…" : "Still connecting to the payment service, almost there…"}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
