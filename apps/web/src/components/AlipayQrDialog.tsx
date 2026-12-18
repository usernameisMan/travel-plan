"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { JournalButton } from "@/components/journal";
import { syncCreditOrder } from "@/lib/credits";

export interface AlipayQrPayment {
  orderId: number;
  qrcodeUrl: string;
  credits?: number;
  priceCny?: string;
}

/** Xunhupay's doc suggests querying every 5–10 seconds */
const POLL_INTERVAL_MS = 5000;
/** The QR code is valid for about 5 minutes */
const QR_LIFETIME_MS = 5 * 60 * 1000;

/**
 * Desktop Alipay checkout: shows Xunhupay's QR code and polls the order until it is paid.
 * Phones skip this and open the Alipay payment page directly.
 */
export function AlipayQrDialog({
  payment,
  isZh,
  onPaid,
  onClose,
}: {
  payment: AlipayQrPayment | null;
  isZh: boolean;
  onPaid: () => void;
  onClose: () => void;
}) {
  const [paid, setPaid] = useState(false);
  const [expired, setExpired] = useState(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  useEffect(() => {
    setPaid(false);
    setExpired(false);
    if (!payment) return;
    let stopped = false;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;

    const poll = async () => {
      if (stopped) return;
      try {
        if ((await syncCreditOrder(payment.orderId)) === "paid") {
          if (stopped) return;
          setPaid(true);
          onPaidRef.current();
          return;
        }
      } catch (err) {
        console.warn("Could not check the Alipay order:", err);
      }
      if (stopped) return;
      if (Date.now() - startedAt > QR_LIFETIME_MS) {
        setExpired(true);
        return;
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    };
    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [payment]);

  const amount = payment?.priceCny ? `¥${Number(payment.priceCny)}` : "";

  return (
    <Dialog open={payment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-mint-deep flex-shrink-0" aria-hidden="true" />
          <DialogTitle className="font-display font-normal text-xl tracking-[0.03em] text-ink">
            {isZh ? "支付宝扫码付款" : "Pay with Alipay"}
          </DialogTitle>
        </div>

        {paid ? (
          <div className="py-6 flex flex-col items-center gap-3 text-center" role="status">
            <CheckCircle2 className="w-12 h-12 text-mint-deep" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">
              {isZh ? "付款成功，积分已到账" : "Paid. Your credits have been added"}
            </p>
            <JournalButton variant="primary" onClick={onClose}>
              {isZh ? "完成" : "Done"}
            </JournalButton>
          </div>
        ) : (
          <>
            {(payment?.credits || amount) && (
              <p className="text-sm text-ink-soft">
                {isZh
                  ? `${payment?.credits ? `${payment.credits} 积分` : ""}${amount ? `，实付 ${amount}` : ""}`
                  : `${payment?.credits ? `${payment.credits} credits` : ""}${amount ? `, ${amount}` : ""}`}
              </p>
            )}
            <div className="mx-auto w-56 h-56 rounded-card border-[1.5px] border-ink bg-white p-2 flex items-center justify-center">
              {expired ? (
                <p className="text-sm text-ink-soft text-center px-4">
                  {isZh ? "二维码已过期，请关闭后重新购买" : "This QR code has expired. Close and buy again"}
                </p>
              ) : payment?.qrcodeUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote QR image from the payment gateway
                <img
                  src={payment.qrcodeUrl}
                  alt={isZh ? "支付宝付款二维码" : "Alipay payment QR code"}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Loader2 className="w-8 h-8 text-peach-deep animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
            </div>
            <DialogDescription className="text-xs leading-relaxed text-ink-muted">
              {isZh
                ? "打开手机支付宝扫一扫，付款后积分会自动到账，这个窗口会自动更新。二维码约 5 分钟内有效。"
                : "Scan with the Alipay app on your phone. Credits are added automatically after payment and this window updates by itself. The code is valid for about 5 minutes."}
            </DialogDescription>
            {!expired && (
              <p className="flex items-center gap-2 text-xs text-ink-soft" role="status">
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                {isZh ? "等待付款…" : "Waiting for payment…"}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
