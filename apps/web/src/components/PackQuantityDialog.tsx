"use client";

import React, { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { JournalButton } from "@/components/journal";
import { formatPrice, type CreditPack } from "@/lib/credits";

/**
 * Asks how many of a credit pack to buy, with the total worked out live, before any order is created.
 * The backend computes the charged amount itself; the total here is the same sum for the buyer to see.
 */
export function PackQuantityDialog({
  pack,
  max,
  isZh,
  showCheckoutUsd,
  onConfirm,
  onClose,
}: {
  /** null closes the dialog */
  pack: CreditPack | null;
  max: number;
  isZh: boolean;
  /** Chinese page paying through Creem: the CNY price is a reference, so show the USD charge too */
  showCheckoutUsd: boolean;
  onConfirm: (pack: CreditPack, quantity: number) => void;
  onClose: () => void;
}) {
  // Kept as typed, so the field can be emptied while editing
  const [text, setText] = useState("1");
  // The last pack stays on screen while the dialog fades out
  const lastPack = useRef<CreditPack | null>(null);
  if (pack) lastPack.current = pack;
  const shown = pack ?? lastPack.current;

  useEffect(() => {
    if (pack) setText("1");
  }, [pack]);

  const quantity = /^\d+$/.test(text) ? Number(text) : 0;
  const valid = quantity >= 1 && quantity <= max;
  const step = (delta: number) => setText(String(Math.min(max, Math.max(1, quantity + delta))));

  const total = shown && { cny: shown.priceCny * quantity, usd: shown.priceUsd * quantity };

  return (
    <Dialog open={pack !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        {shown && total && (
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (pack && valid) onConfirm(pack, quantity);
            }}
          >
            <div className="pr-8">
              <DialogTitle className="font-display font-normal text-xl tracking-[0.03em] text-ink">
                {isZh ? "买几份？" : "How many packs?"}
              </DialogTitle>
              <DialogDescription className="mt-1">
                {isZh
                  ? `每份 ${shown.credits} 积分，${formatPrice({ cny: shown.priceCny, usd: shown.priceUsd }, true)}`
                  : `${shown.credits} credits per pack, ${formatPrice({ cny: shown.priceCny, usd: shown.priceUsd }, false)}`}
              </DialogDescription>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <JournalButton
                  className="w-12 px-0"
                  aria-label={isZh ? "减少一份" : "One fewer"}
                  disabled={quantity <= 1}
                  onClick={() => step(-1)}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </JournalButton>
                <input
                  className="j-field min-w-0 flex-1 text-center font-round text-lg font-semibold tabular-nums"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={isZh ? "购买份数" : "Number of packs"}
                  aria-describedby="pack-quantity-hint"
                  aria-invalid={text !== "" && !valid}
                  value={text}
                  onChange={(e) => setText(e.target.value.trim())}
                  onFocus={(e) => e.target.select()}
                />
                <JournalButton
                  className="w-12 px-0"
                  aria-label={isZh ? "增加一份" : "One more"}
                  disabled={quantity >= max}
                  onClick={() => step(1)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </JournalButton>
              </div>
              <p id="pack-quantity-hint" className={`mt-2 text-xs ${text !== "" && !valid ? "text-peach-deep" : "text-ink-muted"}`}>
                {isZh ? `一次可买 1–${max} 份` : `1–${max} packs per order`}
              </p>
            </div>

            <div
              className="flex items-baseline justify-between gap-3 border-t-[1.5px] border-dashed border-ink/20 pt-4"
              aria-live="polite"
            >
              <span className="text-sm text-ink-soft">
                {isZh ? "共 " : "Total "}
                <span className="font-round font-semibold tabular-nums text-ink">{valid ? shown.credits * quantity : "–"}</span>
                {isZh ? " 积分" : " credits"}
              </span>
              <span className="text-right">
                <span className="font-round text-2xl font-semibold tabular-nums text-peach-deep">
                  {valid ? formatPrice(total, isZh) : "–"}
                </span>
                {showCheckoutUsd && valid && (
                  <span className="block text-xs text-ink-soft">
                    结账约 <span className="font-round tabular-nums">{formatPrice(total, false)}</span>
                  </span>
                )}
              </span>
            </div>

            <JournalButton type="submit" variant="primary" className="w-full" disabled={!valid}>
              {isZh ? "去支付" : "Continue to payment"}
            </JournalButton>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
