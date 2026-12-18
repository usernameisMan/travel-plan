"use client";

import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toaster";
import { HttpError, isNetworkError } from "@/lib/http";
import { isPhotoUploadEnabled, uploadPhoto } from "@/lib/photoUpload";
import { useLanguageStore } from "@/store/languageStore";

const MAX_PHOTOS = 9;

export const parsePhotoUrls = (text: string) =>
  text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

interface Props {
  /** One photo address per line */
  value: string;
  onChange: React.Dispatch<React.SetStateAction<string>>;
  onUploadingChange: (uploading: boolean) => void;
}

/** Photos of a stop: picked from the album when the server can store them, or pasted as addresses. */
export function PhotoField({ value, onChange, onUploadingChange }: Props) {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const inputRef = useRef<HTMLInputElement>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [showUrls, setShowUrls] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // The dialog may close, or move on to another stop, while photos are still on their way
  const mountedRef = useRef(true);
  const uploadingChangeRef = useRef(onUploadingChange);
  uploadingChangeRef.current = onUploadingChange;

  useEffect(() => {
    mountedRef.current = true;
    isPhotoUploadEnabled().then((enabled) => mountedRef.current && setCanUpload(enabled));
    return () => {
      mountedRef.current = false;
      uploadingChangeRef.current(false);
    };
  }, []);

  const urls = parsePhotoUrls(value);

  const handleFiles = async (files: File[]) => {
    const room = MAX_PHOTOS - urls.length;
    const picked = files.slice(0, room);
    if (files.length > room) {
      toast.info(isZh ? `每个地点最多 ${MAX_PHOTOS} 张照片` : `Up to ${MAX_PHOTOS} photos per stop`);
    }
    if (picked.length === 0) return;

    onUploadingChange(true);
    let failure: unknown = null;
    for (let i = 0; i < picked.length; i++) {
      if (!mountedRef.current) return;
      setProgress({ done: i, total: picked.length });
      try {
        const url = await uploadPhoto(picked[i]);
        if (!mountedRef.current) return;
        onChange((prev) => [...parsePhotoUrls(prev), url].join("\n"));
      } catch (error) {
        console.error("Photo upload failed:", error);
        failure = error;
        if (isNetworkError(error)) break;
      }
    }
    if (!mountedRef.current) return;
    setProgress(null);
    onUploadingChange(false);
    if (!failure) return;
    toast.error(
      isNetworkError(failure)
        ? isZh ? "网络不稳定，照片没有全部上传，请重试" : "Connection lost. Some photos were not uploaded"
        : failure instanceof HttpError && failure.body?.code === "PHOTO_LIMIT"
        ? isZh ? "照片数量已达账号上限" : "Your account has reached its photo limit"
        : isZh ? "有照片上传失败，请换一张或稍后重试" : "Some photos could not be uploaded. Try others or try again later"
    );
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium leading-none">{isZh ? "照片（可选）" : "Photos (optional)"}</p>

      {(urls.length > 0 || canUpload) && (
        <div className="grid grid-cols-4 gap-2">
          {urls.map((url, index) => (
            <div key={`${url}-${index}`} className="relative aspect-square">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={isZh ? `照片 ${index + 1}` : `Photo ${index + 1}`}
                className="w-full h-full object-cover rounded-card bg-paper-warm border-[1.5px] border-ink/20"
              />
              <button
                type="button"
                onClick={() => onChange(urls.filter((_, i) => i !== index).join("\n"))}
                aria-label={isZh ? `移除照片 ${index + 1}` : `Remove photo ${index + 1}`}
                className="tap-area absolute top-0 right-0 w-9 h-9 flex items-start justify-end p-1 rounded-card focus-visible:outline focus-visible:outline-[2.5px] focus-visible:-outline-offset-2 focus-visible:outline-sky-deep"
              >
                {/* Paper chip with an ink line: reads on any photo, light or dark */}
                <span className="w-6 h-6 rounded-full bg-paper text-ink border-[1.5px] border-ink flex items-center justify-center shadow-card">
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          ))}
          {canUpload && urls.length < MAX_PHOTOS && (
            <button
              type="button"
              disabled={progress !== null}
              onClick={() => inputRef.current?.click()}
              className="aspect-square rounded-card border-[1.5px] border-dashed border-ink/50 bg-paper text-ink-soft hover:border-solid hover:border-ink hover:text-ink hover:bg-butter/[0.22] disabled:opacity-70 disabled:cursor-progress flex flex-col items-center justify-center gap-1 text-micro font-semibold transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
            >
              {progress ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span role="status">
                    {isZh ? "上传中" : "Uploading"} {progress.done + 1}/{progress.total}
                  </span>
                </>
              ) : (
                <>
                  <ImagePlus className="w-5 h-5" aria-hidden="true" />
                  {isZh ? "添加照片" : "Add photos"}
                </>
              )}
            </button>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          handleFiles(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />

      {canUpload && !showUrls ? (
        <button
          type="button"
          onClick={() => setShowUrls(true)}
          className="tap-area text-xs font-medium text-mint-deep hover:underline underline-offset-2"
        >
          {isZh ? "改用图片网址" : "Use image addresses"}
        </button>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="marker-images" className="text-xs text-ink-soft">
            {isZh ? "图片网址，每行一个" : "Image addresses, one per line"}
          </Label>
          <Textarea
            id="marker-images"
            value={value}
            rows={2}
            placeholder="https://"
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
