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
import { useEffect, useRef, useState } from "react";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { parseMarkerDescription, serializeMarkerDescription } from "@/lib/markerMeta";
import PlaceTypeIcon from "@/components/PlaceTypeIcon";
import { PlaceTypePicker } from "@/components/PlaceTypePicker";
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
  /** Edit-mode button text; defaults to "Done" because the editor only stores the change locally */
  confirmLabel?: string;
  /** Name found near the dropped point; fills the title while the creator has not typed one */
  suggestedTitle?: string;
  /** True while the nearby name is still being looked up */
  suggestingTitle?: boolean;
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
  // Asks before closing would throw away what was written
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const typedTitleRef = useRef(false);
  const initialRef = useRef("");

  const snapshot = () =>
    JSON.stringify([title, summary, ticket, entrance, duration, tips, imagesText, selectedTags, refUrl, selectedType]);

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
      setConfirmDiscard(false);
      typedTitleRef.current = false;
      initialRef.current = JSON.stringify([
        props.initialTitle || "",
        parsed.summary || "",
        parsed.ticket || "",
        parsed.entrance || "",
        parsed.duration || "",
        parsed.tips || "",
        (parsed.images && parsed.images.length > 0 ? parsed.images : parsed.imageUrl ? [parsed.imageUrl] : []).join("\n"),
        parsed.tags || [],
        parsed.refUrl || "",
        props.initialType || "",
      ]);
    }
  }, [props.open, props.initialTitle, props.initialDescription, props.initialType]);

  // A looked-up name arrives after the dialog opens; it never replaces what the creator typed
  useEffect(() => {
    if (!props.open || !props.suggestedTitle || typedTitleRef.current) return;
    setTitle((current) => (current.trim() ? current : props.suggestedTitle || ""));
  }, [props.open, props.suggestedTitle]);

  const isDirty = () => {
    if (props.suggestedTitle && !typedTitleRef.current) {
      // A name filled in by the lookup alone is not the creator's work
      const withoutTitle = JSON.parse(snapshot());
      const initial = JSON.parse(initialRef.current || "[]");
      withoutTitle[0] = initial[0];
      return JSON.stringify(withoutTitle) !== initialRef.current;
    }
    return snapshot() !== initialRef.current;
  };

  const requestClose = () => {
    if (isUploading || isDirty()) {
      setConfirmDiscard(true);
      return;
    }
    setError("");
    props.onOpenChange(false);
  };

  const discardAndClose = () => {
    setConfirmDiscard(false);
    setError("");
    props.onOpenChange(false);
  };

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
        if (open) props.onOpenChange(true);
        else requestClose();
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
          <div className="mt-3 rounded-card border-[1.5px] border-ink/20 bg-paper-warm px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
                <PlaceTypeIcon type={selectedType || "star"} size={24} />
                <span className="truncate">
                  <span className="font-semibold">{getPlaceTypeLabel(selectedType || "star", language)}</span>
                  {!isEdit && props.dayNumber ? (
                    <span className="text-ink-muted">
                      {language === "zh" ? ` · 加入第 ${props.dayNumber} 天` : ` · Day ${props.dayNumber}`}
                    </span>
                  ) : null}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setTypePickerOpen((v) => !v)}
                aria-expanded={typePickerOpen}
                className="min-h-11 shrink-0 rounded-card px-2.5 text-sm font-semibold text-mint-deep hover:bg-butter/[0.22] transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep"
              >
                {typePickerOpen ? (language === "zh" ? "收起" : "Done") : language === "zh" ? "更换类型" : "Change type"}
              </button>
            </div>
            {typePickerOpen && (
              <PlaceTypePicker
                className="mt-2 pb-1"
                value={selectedType || "star"}
                language={language}
                onSelect={(key) => {
                  setSelectedType(key);
                  setTypePickerOpen(false);
                }}
              />
            )}
          </div>

          {/* Creator Editor Tabs */}
          <div className="flex gap-1.5 bg-paper-warm border-[1.5px] border-ink/20 p-1 rounded-control mt-3">
            <button
              type="button"
              onClick={() => setActiveTab("basic")}
              aria-pressed={activeTab === "basic"}
              className={cn(
                "flex-1 min-h-11 text-sm font-semibold rounded-card border-[1.5px] transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
                activeTab === "basic"
                  ? "border-ink bg-paper text-ink shadow-card"
                  : "border-transparent text-ink-soft hover:text-ink hover:bg-butter/[0.18]"
              )}
            >
              {language === "zh" ? "名称和介绍" : "Name & notes"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("guide")}
              aria-pressed={activeTab === "guide"}
              className={cn(
                "flex-1 min-h-11 text-sm font-semibold rounded-card border-[1.5px] transition-colors focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-sky-deep",
                activeTab === "guide"
                  ? "border-ink bg-paper text-ink shadow-card"
                  : "border-transparent text-ink-soft hover:text-ink hover:bg-butter/[0.18]"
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
                  placeholder={
                    props.suggestingTitle
                      ? language === "zh"
                        ? "正在查附近的地名…"
                        : "Looking up the name nearby…"
                      : language === "zh"
                      ? "读者在地图上看到的名字"
                      : "The name readers see on the map"
                  }
                  onChange={(e) => {
                    typedTitleRef.current = true;
                    setTitle(e.target.value);
                    if (error) setError("");
                  }}
                />
                {error && <p className="text-xs text-peach-deep">{error}</p>}
                {!error && props.suggestedTitle && !typedTitleRef.current && title === props.suggestedTitle && (
                  <p className="text-xs text-ink-muted">
                    {language === "zh"
                      ? "按落点附近的地名预填，可以改成更准确的名字。"
                      : "Filled in from the name nearby; change it if it is not quite right."}
                  </p>
                )}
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
                  <Ticket className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
                  <DoorOpen className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
                  <Clock className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
                  <Lightbulb className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
                  <Tag className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                  {language === "zh" ? "亮点标签（可多选）" : "Highlight Tags"}
                </Label>
                <div className="flex flex-wrap gap-2">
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
                        aria-pressed={active}
                        // Dashed pill; pressed turns it solid ink on a butter wash (.j-chip reads aria-pressed)
                        className="j-chip tap-area text-xs"
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-ref" className="flex items-center gap-1.5 text-xs">
                  <Link2 className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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

          {confirmDiscard ? (
            <div
              role="alertdialog"
              aria-label={language === "zh" ? "放弃这些内容？" : "Discard what you wrote?"}
              className="rounded-card border-[1.5px] border-dashed border-butter-deep/60 bg-butter/[0.18] p-3"
            >
              <p className="text-sm text-ink">
                {isUploading
                  ? language === "zh"
                    ? "照片还在上传。现在关闭，刚写的内容和照片都不会保留。"
                    : "A photo is still uploading. Closing now keeps neither the text nor the photos."
                  : isEdit
                  ? language === "zh"
                    ? "刚才的修改还没完成，关闭后不会保留。"
                    : "Your changes are not applied yet and will be lost."
                  : language === "zh"
                  ? "这个地点还没加入路线，关闭后刚写的内容不会保留。"
                  : "This place is not in the route yet. Closing loses what you wrote."}
              </p>
              <div className="mt-2.5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="destructive" onClick={discardAndClose}>
                  {language === "zh" ? "放弃内容" : "Discard"}
                </Button>
                <Button
                  type="button"
                  autoFocus
                  onClick={() => setConfirmDiscard(false)}
                >
                  {language === "zh" ? "继续编辑" : "Keep editing"}
                </Button>
              </div>
            </div>
          ) : (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={requestClose}>
                {t.cancel}
              </Button>
              <Button
                type="submit"
                disabled={isUploading}
              >
                {isEdit
                  ? props.confirmLabel || (language === "zh" ? "完成" : "Done")
                  : props.dayNumber
                  ? language === "zh"
                    ? `加入第 ${props.dayNumber} 天`
                    : `Add to day ${props.dayNumber}`
                  : props.confirmLabel || t.confirm}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateMarkerDialog;
