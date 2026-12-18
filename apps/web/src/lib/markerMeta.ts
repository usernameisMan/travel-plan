export interface MarkerGuideMeta {
  summary: string;
  ticket?: string;     // 门票 / 预约信息，如 "55元 · 需提前预约"
  entrance?: string;   // 入口 / 交通贴士，如 "南门进北门出，地铁3号线熊猫大道站"
  duration?: string;   // 建议游玩时长 / 最佳时段，如 "2-3小时 · 7:30开园最佳"
  tips?: string;       // 避坑指南 / 隐藏机位
  imageUrl?: string;   // 单图兼容字段
  images?: string[];   // 多图攻略画廊 URL 列表
  tags?: string[];     // 特色标签，如 ["必打卡", "免费", "拍照机位"]
  refUrl?: string;     // 购票或官方参考链接
}

const META_MARKER_START = "<!--PLANPINGO_META:";
const META_MARKER_END = "-->";

/** Strictly allow only http: / https: URLs to prevent javascript:/data: XSS */
export function sanitizeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function parseMarkerDescription(raw?: string | null): MarkerGuideMeta {
  if (!raw || typeof raw !== "string") {
    return { summary: "" };
  }
  const startIdx = raw.indexOf(META_MARKER_START);
  if (startIdx === -1) {
    return { summary: raw.trim() };
  }
  const summary = raw.slice(0, startIdx).trim();
  const endIdx = raw.lastIndexOf(META_MARKER_END);
  if (endIdx < startIdx + META_MARKER_START.length) {
    return { summary };
  }
  const jsonStr = raw.slice(startIdx + META_MARKER_START.length, endIdx);
  try {
    const parsed = JSON.parse(jsonStr);
    const rawImages: string[] = Array.isArray(parsed.images)
      ? parsed.images.filter((u: any) => typeof u === "string" && u.trim())
      : parsed.imageUrl && typeof parsed.imageUrl === "string"
      ? [parsed.imageUrl.trim()]
      : [];
    const images: string[] = rawImages
      .map((u) => sanitizeHttpUrl(u))
      .filter((u): u is string => Boolean(u));
    const tags: string[] = Array.isArray(parsed.tags)
      ? parsed.tags.filter((t: any) => typeof t === "string" && t.trim())
      : [];

    return {
      summary,
      ticket: typeof parsed.ticket === "string" ? parsed.ticket : undefined,
      entrance: typeof parsed.entrance === "string" ? parsed.entrance : undefined,
      duration: typeof parsed.duration === "string" ? parsed.duration : undefined,
      tips: typeof parsed.tips === "string" ? parsed.tips : undefined,
      imageUrl: images[0] || (typeof parsed.imageUrl === "string" ? parsed.imageUrl : undefined),
      images,
      tags,
      refUrl: typeof parsed.refUrl === "string" ? parsed.refUrl : undefined,
    };
  } catch {
    return { summary };
  }
}

export function serializeMarkerDescription(meta: MarkerGuideMeta): string {
  const summary = (meta.summary || "").trim();
  const extra: Record<string, any> = {};
  if (meta.ticket?.trim()) extra.ticket = meta.ticket.trim();
  if (meta.entrance?.trim()) extra.entrance = meta.entrance.trim();
  if (meta.duration?.trim()) extra.duration = meta.duration.trim();
  if (meta.tips?.trim()) extra.tips = meta.tips.trim();

  const cleanedImages = (meta.images || [])
    .map((u) => u.trim())
    .filter(Boolean);
  if (cleanedImages.length === 0 && meta.imageUrl?.trim()) {
    cleanedImages.push(meta.imageUrl.trim());
  }
  if (cleanedImages.length > 0) {
    extra.imageUrl = cleanedImages[0];
    extra.images = cleanedImages;
  }

  const cleanedTags = (meta.tags || []).map((t) => t.trim()).filter(Boolean);
  if (cleanedTags.length > 0) {
    extra.tags = cleanedTags;
  }

  if (meta.refUrl?.trim()) extra.refUrl = meta.refUrl.trim();

  if (Object.keys(extra).length === 0) {
    return summary;
  }
  return `${summary}\n${META_MARKER_START}${JSON.stringify(extra)}${META_MARKER_END}`;
}

export function hasRichGuideMeta(meta: MarkerGuideMeta): boolean {
  return Boolean(
    meta.ticket ||
      meta.entrance ||
      meta.duration ||
      meta.tips ||
      meta.imageUrl ||
      (meta.images && meta.images.length > 0) ||
      (meta.tags && meta.tags.length > 0) ||
      meta.refUrl
  );
}

/** A rewritten description knows nothing of the photos and practical details added by hand, so carry them over. */
export function keepGuideMeta(rewritten: string | undefined, original: string | undefined): string {
  const before = parseMarkerDescription(original);
  if (!hasRichGuideMeta(before)) return rewritten || "";
  const after = parseMarkerDescription(rewritten);
  if (hasRichGuideMeta(after)) return rewritten || "";
  return serializeMarkerDescription({ ...before, summary: after.summary || before.summary });
}
