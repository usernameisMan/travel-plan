"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useEffect, useState } from "react";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { markers } from "@/constant";
import { parseMarkerDescription, serializeMarkerDescription } from "@/lib/markerMeta";
import PlaceTypeIcon, { PlaceTypeName } from "@/components/PlaceTypeIcon";
import { getPlaceTypeLabel } from "@/lib/placeTypes";
import { cn } from "@/lib/utils";
import { PhotoField, parsePhotoUrls } from "./PhotoField";
import { Ticket, DoorOpen, Clock, Lightbulb, Link2, Tag } from "lucide-react";

const PRESET_TAGS_ZH = ["必打卡", "免费", "需预约", "美食推荐", "拍照机位", "夜游推荐", "亲子友好", "小众秘境"];
const PRESET_TAGS_EN = ["Must-Visit", "Free", "Booking Req.", "Food", "Photo Spot", "Night View", "Family", "Hidden Gem"];

interface Props {
  className?: string;
  open: boolean;
  setCreateMarkerDialogDisplayStatus: (open: boolean) => void;
  onconfirm: (title: string, description: string, type?: string) => void;
  onOpenChange: (open: boolean) => void;
  initialTitle?: string;
  initialDescription?: string;
  initialType?: string;
  mode?: "create" | "edit";
  /** Day the new place joins, shown in the header and on the confirm button (create mode) */
  dayNumber?: number;
}

const CreateMarkerDialog: React.FC<Props> = (props) => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [ticket, setTicket] = useState("");
  const [entrance, setEntrance] = useState("");
  const [duration, setDuration] = useState("");
  const [tips, setTips] = useState("");
  const [imagesText, setImagesText] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [refUrl, setRefUrl] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [activeTab, setActiveTab] = useState<"basic" | "guide">("basic");
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (props.open) {
      const parsed = parseMarkerDescription(props.initialDescription);
      setTitle(props.initialTitle || "");
      setSummary(parsed.summary || "");
      setTicket(parsed.ticket || "");
      setEntrance(parsed.entrance || "");
      setDuration(parsed.duration || "");
      setTips(parsed.tips || "");
      setImagesText((parsed.images && parsed.images.length > 0 ? parsed.images : parsed.imageUrl ? [parsed.imageUrl] : []).join("\n"));
      setSelectedTags(parsed.tags || []);
      setRefUrl(parsed.refUrl || "");
      setSelectedType(props.initialType || "");
      setActiveTab("basic");
      setTypePickerOpen(false);
      setError("");
    }
  }, [props.open, props.initialTitle, props.initialDescription, props.initialType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(language === "zh" ? "请输入地点名称" : "Please enter a stop title");
      setActiveTab("basic");
      return;
    }
    const parsedImages = parsePhotoUrls(imagesText);
    const serialized = serializeMarkerDescription({
      summary,
      ticket,
      entrance,
      duration,
      tips,
      images: parsedImages,
      tags: selectedTags,
      refUrl,
    });
    props.onconfirm(title.trim(), serialized, selectedType || undefined);
    setError("");
    props.setCreateMarkerDialogDisplayStatus(false);
  };

  const isEdit = props.mode === "edit";

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) setError("");
        props.onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isEdit ? (language === "zh" ? "编辑地点" : "Edit place") : t.createMarker}
            </DialogTitle>
            <DialogDescription>
              {language === "zh"
                ? "读者点开地图上的这个地点时，会看到这里写的内容。"
                : "Readers see this when they open the place on the map."}
            </DialogDescription>
          </DialogHeader>


          {/* Type and day at a glance; the full picker opens only on request (no nested scroll) */}
          <div className="mt-3 rounded-xl border border-gray-200 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm text-gray-800">
                <PlaceTypeIcon type={selectedType || "star"} size={24} />
                <span className="truncate">
                  <span className="font-semibold">{getPlaceTypeLabel(selectedType || "star", language)}</span>
                  {!isEdit && props.dayNumber ? (
                    <span className="text-gray-500">
                      {language === "zh" ? ` · 加入第 ${props.dayNumber} 天` : ` · Day ${props.dayNumber}`}
                    </span>
                  ) : null}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setTypePickerOpen((v) => !v)}
                aria-expanded={typePickerOpen}
                className="min-h-[40px] shrink-0 rounded-lg px-2.5 text-sm font-medium text-brand-700 hover:bg-brand-50"
              >
                {typePickerOpen ? (language === "zh" ? "收起" : "Done") : language === "zh" ? "更换类型" : "Change type"}
              </button>
            </div>
            {typePickerOpen && (
              <div className="mt-2 grid grid-cols-4 sm:grid-cols-5 gap-1.5 pb-1">
                {markers.map((m) => (
                  <button
                    type="button"
                    key={m.fileName}
                    onClick={() => {
                      setSelectedType(m.fileName);
                      setTypePickerOpen(false);
                    }}
                    aria-pressed={selectedType === m.fileName}
                    className={cn(
                      "flex min-h-[60px] flex-col items-center p-1.5 rounded-lg border text-[11px] transition-colors",
                      selectedType === m.fileName
                        ? "border-brand-500 bg-brand-50"
                        : "border-gray-200 hover:border-brand-300"
                    )}
                  >
                    <PlaceTypeIcon type={m.fileName} size={24} />
                    <span className="w-full text-center mt-0.5 text-gray-700 leading-tight line-clamp-2 break-words">
                      <PlaceTypeName name={language === "zh" ? m.zhName : m.name} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Creator Editor Tabs */}
          <div className="flex gap-1.5 bg-gray-100 p-1 rounded-xl mt-3">
            <button
              type="button"
              onClick={() => setActiveTab("basic")}
              className={cn(
                "flex-1 min-h-[40px] text-sm font-semibold rounded-lg transition",
                activeTab === "basic"
                  ? "bg-white text-brand-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              )}
            >
              {language === "zh" ? "名称和介绍" : "Name & notes"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("guide")}
              className={cn(
                "flex-1 min-h-[40px] text-sm font-semibold rounded-lg transition",
                activeTab === "guide"
                  ? "bg-white text-brand-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              )}
            >
              {language === "zh" ? "门票、入口和贴士" : "Tickets, entrance & tips"}
            </button>
          </div>

          {activeTab === "basic" ? (
            <div className="grid gap-3.5 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="marker-title">{t.title} *</Label>
                <Input
                  id="marker-title"
                  value={title}
                  autoFocus
                  placeholder={language === "zh" ? "例如：成都大熊猫繁育研究基地" : "e.g., Senso-ji Temple"}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError("");
                  }}
                />
                {error && <p className="text-xs text-red-600">{error}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="marker-desc">
                  {language === "zh" ? "介绍" : t.description}
                </Label>
                <Textarea
                  id="marker-desc"
                  value={summary}
                  rows={4}
                  placeholder={
                    language === "zh"
                      ? "写下你的游玩路线建议、必看亮点、拍照机位或美食推荐…"
                      : "Share highlights, photo spots, or food recommendations…"
                  }
                  onChange={(e) => setSummary(e.target.value)}
                />
              </div>

            </div>
          ) : (
            <div className="grid gap-3 py-4">
              <div className="space-y-1">
                <Label htmlFor="marker-ticket" className="flex items-center gap-1.5 text-xs">
                  <Ticket className="w-3.5 h-3.5 text-gray-500" />
                  {language === "zh" ? "门票与预约信息" : "Tickets & Booking"}
                </Label>
                <Input
                  id="marker-ticket"
                  value={ticket}
                  placeholder={
                    language === "zh"
                      ? "例如：门票 55 元，需提前 1 天在官方公众号预约"
                      : "e.g., ¥55, advance booking required"
                  }
                  onChange={(e) => setTicket(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-entrance" className="flex items-center gap-1.5 text-xs">
                  <DoorOpen className="w-3.5 h-3.5 text-gray-500" />
                  {language === "zh" ? "推荐入口 / 停车 / 地铁口" : "Entrance & Access"}
                </Label>
                <Input
                  id="marker-entrance"
                  value={entrance}
                  placeholder={
                    language === "zh"
                      ? "例如：南门进西门出，地铁3号线熊猫大道A口转摆渡车"
                      : "e.g., Enter via South Gate, Exit C of Metro Line 3"
                  }
                  onChange={(e) => setEntrance(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-duration" className="flex items-center gap-1.5 text-xs">
                  <Clock className="w-3.5 h-3.5 text-gray-500" />
                  {language === "zh" ? "建议游玩时长 / 最佳时段" : "Recommended Duration & Best Time"}
                </Label>
                <Input
                  id="marker-duration"
                  value={duration}
                  placeholder={
                    language === "zh"
                      ? "例如：2.5~3 小时 · 建议 7:30 开园即入"
                      : "e.g., 2-3 hours · Arrive before 8 AM"
                  }
                  onChange={(e) => setDuration(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-tips" className="flex items-center gap-1.5 text-xs">
                  <Lightbulb className="w-3.5 h-3.5 text-gray-500" />
                  {language === "zh" ? "避坑指南 / 独家贴士" : "Pitfalls & Pro Tips"}
                </Label>
                <Textarea
                  id="marker-tips"
                  value={tips}
                  rows={2}
                  placeholder={
                    language === "zh"
                      ? "例如：园区很大建议买10元观光车；不要在门口买高价纪念品"
                      : "e.g., Buy the shuttle pass to save 6km of walking"
                  }
                  onChange={(e) => setTips(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5 text-xs">
                  <Tag className="w-3.5 h-3.5 text-brand-500" />
                  {language === "zh" ? "亮点标签（可多选）" : "Highlight Tags"}
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {(language === "zh" ? PRESET_TAGS_ZH : PRESET_TAGS_EN).map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        type="button"
                        key={tag}
                        onClick={() =>
                          setSelectedTags((prev) =>
                            active ? prev.filter((t) => t !== tag) : [...prev, tag]
                          )
                        }
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[11px] font-medium border transition",
                          active
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-gray-200 bg-white text-gray-600 hover:border-brand-300"
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-ref" className="flex items-center gap-1.5 text-xs">
                  <Link2 className="w-3.5 h-3.5 text-brand-500" />
                  {language === "zh" ? "购票/参考链接（可选）" : "Reference Link (optional)"}
                </Label>
                <Input
                  id="marker-ref"
                  value={refUrl}
                  placeholder="https://..."
                  onChange={(e) => setRefUrl(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Stays mounted on both tabs, so switching does not cancel an upload */}
          <div className={cn("pb-4", activeTab !== "basic" && "hidden")}>
            <PhotoField value={imagesText} onChange={setImagesText} onUploadingChange={setIsUploading} />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => props.onOpenChange(false)}
            >
              {t.cancel}
            </Button>
            <Button
              type="submit"
              disabled={isUploading}
              className="bg-brand-600 hover:bg-brand-700 text-white border-0"
            >
              {isEdit
                ? language === "zh"
                  ? "保存"
                  : "Save"
                : props.dayNumber
                ? language === "zh"
                  ? `加入第 ${props.dayNumber} 天`
                  : `Add to day ${props.dayNumber}`
                : t.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateMarkerDialog;
