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
import Image from "next/image";
import { cn } from "@/lib/utils";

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
  const [title, setTitle] = useState(props.initialTitle || "");
  const [description, setDescription] = useState(props.initialDescription || "");
  const [selectedType, setSelectedType] = useState(props.initialType || "");
  const [error, setError] = useState("");

  useEffect(() => {
    if (props.open) {
      setTitle(props.initialTitle || "");
      setDescription(props.initialDescription || "");
      setSelectedType(props.initialType || "");
      setError("");
    }
  }, [props.open, props.initialTitle, props.initialDescription, props.initialType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(language === "zh" ? "请输入地点名称" : "Please enter a stop title");
      return;
    }
    props.onconfirm(title.trim(), description.trim(), selectedType || undefined);
    setTitle("");
    setDescription("");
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
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? language === "zh"
                  ? "编辑行程点"
                  : "Edit Stop"
                : t.createMarker}
            </DialogTitle>
            <DialogDescription>
              {isEdit
                ? language === "zh"
                  ? "修改该地点的名称、分类或备注说明"
                  : "Update the title, category, or notes for this stop"
                : t.markerDescription}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="marker-title">{t.title} *</Label>
              <Input
                id="marker-title"
                value={title}
                autoFocus
                placeholder={language === "zh" ? "例如：宽窄巷子" : "e.g., Senso-ji Temple"}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError("");
                }}
              />
              {error && <p className="text-xs text-red-500">{error}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="marker-desc">{t.description}</Label>
              <Textarea
                id="marker-desc"
                value={description}
                rows={3}
                placeholder={language === "zh" ? "添加游玩建议、美食推荐或注意事项…" : "Add tips, notes, or highlights…"}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {(isEdit || props.initialType) && (
              <div className="space-y-1.5">
                <Label>{language === "zh" ? "地点分类" : "Category"}</Label>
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
