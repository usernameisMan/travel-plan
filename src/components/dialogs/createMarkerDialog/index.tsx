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
import Image from "next/image";
import { cn } from "@/lib/utils";
import { Ticket, DoorOpen, Clock, Lightbulb, ImageIcon, Link2, Tag } from "lucide-react";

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
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [refUrl, setRefUrl] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [activeTab, setActiveTab] = useState<"basic" | "guide">("basic");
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
    const parsedImages = imagesText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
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
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? language === "zh"
                  ? "编辑景点攻略详情"
                  : "Edit Spot Guide"
                : t.createMarker}
            </DialogTitle>
            <DialogDescription>
              {language === "zh"
                ? "完善基础介绍、门票预约、入口交通与避坑贴士，点击地图标记即可展开查看"
                : "Add practical guide details like tickets, entrance tips, and duration for readers"}
            </DialogDescription>
          </DialogHeader>

          {/* Creator Editor Tabs */}
          <div className="flex gap-1.5 bg-gray-100 p-1 rounded-xl mt-3">
            <button
              type="button"
              onClick={() => setActiveTab("basic")}
              className={cn(
                "flex-1 py-1.5 text-xs font-semibold rounded-lg transition",
                activeTab === "basic"
                  ? "bg-white text-purple-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              )}
            >
              {language === "zh" ? "基础信息 & 攻略正文" : "Basic & Guide"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("guide")}
              className={cn(
                "flex-1 py-1.5 text-xs font-semibold rounded-lg transition",
                activeTab === "guide"
                  ? "bg-white text-purple-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              )}
            >
              {language === "zh" ? "门票 / 入口 / 避坑拓展" : "Tickets / Entrance / Tips"}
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
                {error && <p className="text-xs text-red-500">{error}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="marker-desc">
                  {language === "zh" ? "攻略正文 / 亮点介绍" : t.description}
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

              {(isEdit || props.initialType) && (
                <div className="space-y-1.5">
                  <Label>{language === "zh" ? "标记图标分类" : "Category Icon"}</Label>
                  <div className="grid grid-cols-5 gap-1.5 max-h-32 overflow-y-auto p-1">
                    {markers.map((m) => (
                      <button
                        type="button"
                        key={m.fileName}
                        onClick={() => setSelectedType(m.fileName)}
                        title={language === "zh" ? m.zhName : m.name}
                        className={cn(
                          "flex flex-col items-center p-1.5 rounded-lg border text-[10px] transition",
                          selectedType === m.fileName
                            ? "border-purple-500 bg-purple-50 ring-1 ring-purple-300"
                            : "border-gray-200 hover:border-purple-300"
                        )}
                      >
                        <Image
                          src={`/markers/resized/${m.fileName}.png`}
                          alt={m.name}
                          width={22}
                          height={22}
                        />
                        <span className="truncate w-full text-center mt-0.5 text-gray-600">
                          {language === "zh" ? m.zhName : m.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-3 py-4">
              <div className="space-y-1">
                <Label htmlFor="marker-ticket" className="flex items-center gap-1.5 text-xs">
                  <Ticket className="w-3.5 h-3.5 text-pink-500" />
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
                  <DoorOpen className="w-3.5 h-3.5 text-sky-500" />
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
                  <Clock className="w-3.5 h-3.5 text-emerald-500" />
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
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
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
                  <Tag className="w-3.5 h-3.5 text-purple-500" />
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
                            ? "border-purple-500 bg-purple-500 text-white"
                            : "border-gray-200 bg-white text-gray-600 hover:border-purple-300"
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-img" className="flex items-center gap-1.5 text-xs">
                  <ImageIcon className="w-3.5 h-3.5 text-purple-500" />
                  {language === "zh" ? "攻略配图 URL（支持多张，每行一个）" : "Photo URLs (one per line)"}
                </Label>
                <Textarea
                  id="marker-img"
                  rows={2}
                  value={imagesText}
                  placeholder={"https://example.com/photo1.jpg\nhttps://example.com/photo2.jpg"}
                  onChange={(e) => setImagesText(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="marker-ref" className="flex items-center gap-1.5 text-xs">
                  <Link2 className="w-3.5 h-3.5 text-purple-500" />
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
              className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0"
            >
              {t.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateMarkerDialog;
