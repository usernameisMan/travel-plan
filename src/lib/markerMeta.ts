export interface MarkerGuideMeta {
  summary: string;
  ticket?: string;     // 门票 / 预约信息，如 "55元 · 需提前预约"
  entrance?: string;   // 入口 / 交通贴士，如 "南门进北门出，地铁3号线熊猫大道站"
  duration?: string;   // 建议游玩时长 / 最佳时段，如 "2-3小时 · 7:30开园最佳"
  tips?: string;       // 避坑指南 / 隐藏机位
  imageUrl?: string;   // 景点攻略配图 URL
  refUrl?: string;     // 购票或官方参考链接
}

const META_MARKER_START = "\n<!--PLANPINGO_META:";
const META_MARKER_END = "-->";

export function parseMarkerDescription(raw?: string | null): MarkerGuideMeta {
  if (!raw || typeof raw !== "string") {
    return { summary: "" };
  }
  const startIdx = raw.indexOf(META_MARKER_START);
  if (startIdx === -1) {
    return { summary: raw.trim() };
  }
  const summary = raw.slice(0, startIdx).trim();
  const endIdx = raw.indexOf(META_MARKER_END, startIdx + META_MARKER_START.length);
  if (endIdx === -1) {
    return { summary };
  }
  const jsonStr = raw.slice(startIdx + META_MARKER_START.length, endIdx);
  try {
    const parsed = JSON.parse(jsonStr);
    return {
      summary,
      ticket: typeof parsed.ticket === "string" ? parsed.ticket : undefined,
      entrance: typeof parsed.entrance === "string" ? parsed.entrance : undefined,
      duration: typeof parsed.duration === "string" ? parsed.duration : undefined,
      tips: typeof parsed.tips === "string" ? parsed.tips : undefined,
      imageUrl: typeof parsed.imageUrl === "string" ? parsed.imageUrl : undefined,
      refUrl: typeof parsed.refUrl === "string" ? parsed.refUrl : undefined,
    };
  } catch {
    return { summary };
  }
}

export function serializeMarkerDescription(meta: MarkerGuideMeta): string {
  const summary = (meta.summary || "").trim();
  const extra: Record<string, string> = {};
  if (meta.ticket?.trim()) extra.ticket = meta.ticket.trim();
  if (meta.entrance?.trim()) extra.entrance = meta.entrance.trim();
  if (meta.duration?.trim()) extra.duration = meta.duration.trim();
  if (meta.tips?.trim()) extra.tips = meta.tips.trim();
  if (meta.imageUrl?.trim()) extra.imageUrl = meta.imageUrl.trim();
  if (meta.refUrl?.trim()) extra.refUrl = meta.refUrl.trim();

  if (Object.keys(extra).length === 0) {
    return summary;
  }
  return `${summary}${META_MARKER_START}${JSON.stringify(extra)}${META_MARKER_END}`;
}

export function hasRichGuideMeta(meta: MarkerGuideMeta): boolean {
  return Boolean(
    meta.ticket || meta.entrance || meta.duration || meta.tips || meta.imageUrl || meta.refUrl
  );
}
