"use client";

import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import qrcode from "qrcode-generator";
import { journalButtonClass } from "@/components/journal";
import { MAP_INK, MAP_PAPER } from "@/lib/dayColors";

const CARD_WIDTH = 600;
const QR_SIZE = 480;
const MARGIN = (CARD_WIDTH - QR_SIZE) / 2;
const CAPTION_FONT = "-apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif";

function fitText(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > width) chars.pop();
  return `${chars.join("")}…`;
}

/** The code with its captions as one PNG, so it still says what it is after being saved and sent on */
function drawCard(url: string, captions: string[]): string {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const cells = qr.getModuleCount();
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = MARGIN * 2 + QR_SIZE + captions.length * 44;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.fillStyle = MAP_PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = MAP_INK;
  // Whole pixels per cell: blurred edges are harder to scan
  const cell = Math.floor(QR_SIZE / cells);
  const start = Math.round((CARD_WIDTH - cell * cells) / 2);
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(start + col * cell, start + row * cell, cell, cell);
    }
  }
  ctx.textAlign = "center";
  captions.forEach((caption, i) => {
    ctx.font = `${i === 0 ? "600 30px" : "24px"} ${CAPTION_FONT}`;
    ctx.fillText(fitText(ctx, caption, CARD_WIDTH - 60), CARD_WIDTH / 2, MARGIN + QR_SIZE + 40 + i * 44);
  });
  return canvas.toDataURL("image/png");
}

/**
 * A QR code of a route link or a share code's link. The mini program reads both (its utils/recognize.js);
 * any other scanner opens the link in the browser.
 */
export function RouteQr({ url, title, code, isZh }: { url: string; title: string; code?: string; isZh: boolean }) {
  const [image, setImage] = useState("");
  useEffect(() => {
    try {
      const hint = isZh ? "在 PlanPinGo 小程序里扫码查看" : "Scan in the PlanPinGo mini program";
      setImage(drawCard(url, [title, ...(code ? [code] : []), hint].filter(Boolean)));
    } catch (error) {
      console.error("Could not draw the QR code:", error);
      setImage("");
    }
  }, [url, title, code, isZh]);

  if (!image) return null;
  return (
    <div className="space-y-2 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn on the page, nothing to optimize */}
      <img
        src={image}
        alt={isZh ? `「${title}」的二维码` : `QR code for ${title}`}
        className="mx-auto w-56 rounded-card border-[1.5px] border-ink"
      />
      <a href={image} download={`planpingo-${code || "route"}.png`} className={journalButtonClass("paper", "sm", "min-h-[44px]")}>
        <Download className="w-4 h-4" aria-hidden="true" />
        {isZh ? "保存图片" : "Save image"}
      </a>
      <p className="text-xs text-ink-soft leading-relaxed">
        {isZh
          ? "在 PlanPinGo 小程序的「查攻略」里点「扫二维码」，用相机扫或从相册选这张图。用微信「扫一扫」会打开网页。"
          : "In the PlanPinGo mini program, tap 扫二维码 and scan this or pick it from your album. Other scanners open the web page."}
      </p>
    </div>
  );
}
