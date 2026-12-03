"use client";

import React from "react";
import { parseMarkerDescription } from "@/lib/markerMeta";
import { getMarkerLabel } from "@/constant";
import { useLanguageStore } from "@/store/languageStore";
import { Button } from "@/components/ui/button";
import {
  X,
  Ticket,
  DoorOpen,
  Clock,
  Lightbulb,
  ExternalLink,
  Pencil,
  Navigation,
} from "lucide-react";

export interface SpotDetailData {
  dayIndex: number;
  trackIndex: number;
  title: string;
  type: string;
  description?: string;
  lng: number;
  lat: number;
  dayColor?: string;
}

interface Props {
  spot: SpotDetailData | null;
  onClose: () => void;
  onEdit?: () => void;
  onNavigate?: (spot: SpotDetailData) => void;
}

export const SpotDetailCard: React.FC<Props> = ({
  spot,
  onClose,
  onEdit,
  onNavigate,
}) => {
  const { language } = useLanguageStore();
  if (!spot) return null;

  const meta = parseMarkerDescription(spot.description);
  const categoryLabel = getMarkerLabel(spot.type || "star", language);
  const accentColor = spot.dayColor || "#7C3AED";

  return (
    <div className="absolute bottom-16 left-4 right-4 sm:right-auto sm:w-[360px] z-40 bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-purple-100 overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200">
      {/* Optional Cover Photo */}
      {meta.imageUrl && (
        <div className="relative h-32 w-full bg-gray-100 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={meta.imageUrl}
            alt={spot.title}
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.currentTarget.parentElement as HTMLElement).style.display = "none";
            }}
          />
          <button
            onClick={onClose}
            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className="w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5 shadow"
              style={{ backgroundColor: accentColor }}
            >
              {spot.trackIndex + 1}
            </div>
            <div className="min-w-0">
              <h4 className="font-bold text-gray-900 text-base leading-snug">
                {spot.title}
              </h4>
              <span className="inline-flex items-center text-[11px] font-medium text-purple-700 bg-purple-50 rounded-full px-2 py-0.5 mt-1">
                {categoryLabel}
              </span>
            </div>
          </div>
          {!meta.imageUrl && (
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 flex items-center justify-center flex-shrink-0 transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Structured Practical Info Badges */}
        {(meta.ticket || meta.entrance || meta.duration) && (
          <div className="space-y-1.5 bg-purple-50/60 border border-purple-100 rounded-xl p-2.5 text-xs">
            {meta.ticket && (
              <div className="flex items-start gap-2 text-gray-700">
                <Ticket className="w-3.5 h-3.5 text-pink-500 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-semibold text-gray-900">
                    {language === "zh" ? "门票/预约：" : "Tickets: "}
                  </span>
                  <span>{meta.ticket}</span>
                </div>
              </div>
            )}
            {meta.entrance && (
              <div className="flex items-start gap-2 text-gray-700">
                <DoorOpen className="w-3.5 h-3.5 text-sky-500 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-semibold text-gray-900">
                    {language === "zh" ? "入口/交通：" : "Entrance: "}
                  </span>
                  <span>{meta.entrance}</span>
                </div>
              </div>
            )}
            {meta.duration && (
              <div className="flex items-start gap-2 text-gray-700">
                <Clock className="w-3.5 h-3.5 text-emerald-500 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-semibold text-gray-900">
                    {language === "zh" ? "建议时长：" : "Duration: "}
                  </span>
                  <span>{meta.duration}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Guide Description */}
        {meta.summary ? (
          <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">
            {meta.summary}
          </p>
        ) : (
          !meta.ticket &&
          !meta.entrance &&
          !meta.tips && (
            <p className="text-xs text-gray-400 italic">
              {language === "zh"
                ? "暂无详细攻略描述，点击下方可补充门票、入口与避坑贴士。"
                : "No detailed notes yet."}
            </p>
          )
        )}

        {/* Pitfall / Pro Tips Callout */}
        {meta.tips && (
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200/80 rounded-xl p-2.5 text-xs text-amber-900">
            <Lightbulb className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {language === "zh" ? "避坑/贴士：" : "Pro Tip: "}
              </span>
              <span className="whitespace-pre-wrap">{meta.tips}</span>
            </div>
          </div>
        )}

        {/* External Reference / Booking Link */}
        {meta.refUrl && (
          <a
            href={meta.refUrl.startsWith("http") ? meta.refUrl : `https://${meta.refUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-600 hover:text-purple-800 hover:underline"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {language === "zh" ? "查看官方/购票链接" : "Open booking / reference link"}
          </a>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
          {onEdit && (
            <Button
              size="sm"
              onClick={onEdit}
              className="flex-1 h-8 rounded-xl text-xs bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0"
            >
              <Pencil className="w-3.5 h-3.5 mr-1.5" />
              {language === "zh" ? "编辑攻略详情" : "Edit Guide"}
            </Button>
          )}
          {onNavigate && (
            <Button
              size="sm"
              variant={onEdit ? "outline" : "default"}
              onClick={() => onNavigate(spot)}
              className={
                onEdit
                  ? "h-8 rounded-xl text-xs border-purple-200 text-purple-700 hover:bg-purple-50"
                  : "flex-1 h-8 rounded-xl text-xs bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0"
              }
            >
              <Navigation className="w-3.5 h-3.5 mr-1.5" />
              {language === "zh" ? "导航前往" : "Navigate"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
