import { parseMarkerDescription } from "@/lib/markerMeta";

export interface ExportableMarker {
  title: string;
  description?: string;
  type?: string;
  location?: { lng: number | string; lat: number | string };
}

export interface ExportableDay {
  dayText?: string;
  name?: string;
  description?: string;
  markers?: ExportableMarker[];
}

export function buildItineraryMarkdown(
  planName: string,
  planDescription: string | undefined,
  days: ExportableDay[],
  language: string
): string {
  const lines: string[] = [];
  lines.push(`# ${planName}`);
  if (planDescription) {
    lines.push("", `> ${planDescription}`);
  }
  lines.push("");

  days.forEach((day, dayIdx) => {
    const dayTitle =
      day.dayText || day.name || (language === "zh" ? `第${dayIdx + 1}天` : `Day ${dayIdx + 1}`);
    lines.push(`## ${dayTitle}`);
    if (day.description) {
      lines.push("", day.description);
    }
    lines.push("");
    const markers = day.markers || [];
    if (markers.length === 0) {
      lines.push(language === "zh" ? "- （暂无地点）" : "- (No stops)");
    } else {
      markers.forEach((m, idx) => {
        const meta = parseMarkerDescription(m.description);
        const desc = meta.summary ? ` — ${meta.summary}` : "";
        lines.push(`${idx + 1}. **${m.title}**${desc}`);
        if (meta.ticket) {
          lines.push(`   - 🎫 ${language === "zh" ? "门票/预约" : "Tickets"}: ${meta.ticket}`);
        }
        if (meta.entrance) {
          lines.push(`   - 🚪 ${language === "zh" ? "入口/交通" : "Entrance"}: ${meta.entrance}`);
        }
        if (meta.duration) {
          lines.push(`   - ⏰ ${language === "zh" ? "建议时长" : "Duration"}: ${meta.duration}`);
        }
        if (meta.tips) {
          lines.push(`   - 💡 ${language === "zh" ? "避坑贴士" : "Pro Tip"}: ${meta.tips}`);
        }
      });
    }
    lines.push("");
  });

  lines.push(
    "---",
    language === "zh"
      ? "*由 PlanPinGo 生成*"
      : "*Generated with PlanPinGo*"
  );

  return lines.join("\n");
}

export function downloadItineraryMarkdown(
  planName: string,
  planDescription: string | undefined,
  days: ExportableDay[],
  language: string
) {
  const md = buildItineraryMarkdown(planName, planDescription, days, language);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = (planName || "travel-plan").replace(/[\\/:*?"<>|]/g, "_");
  a.download = `${safeName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
