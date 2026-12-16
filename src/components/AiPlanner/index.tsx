"use client";

import React, { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sparkles, Send, X, ChevronDown, ChevronUp, MapPin, Bot, User, ImageIcon, Trash2, Square } from "lucide-react";
import { LazyMarkdown } from "./LazyMarkdown";
import { API_BASE_URL, HttpError } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { DayTrack } from "@/components/traveTracks/Track";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  imageBase64?: string;
  routeSuggestion?: RouteSuggestion | null;
  isStreaming?: boolean;
}

interface PlaceSuggestion {
  name: string;
  type: string;
  description: string;
  lng: number;
  lat: number;
  travelTime?: string;
}

interface DaySuggestion {
  dayText: string;
  description: string;
  places: PlaceSuggestion[];
}

interface RouteSuggestion {
  days: DaySuggestion[];
}

interface Props {
  onApplyRoute: (tracks: DayTrack[], mode?: "replace" | "append") => void;
  currentTracksCount: number;
  /** 当前画布上的行程，供 AI 进行上下文局部微调 */
  currentItinerary?: DayTrack[];
  /** 是否默认展开（如从首页「体验 AI 规划」跳转而来） */
  defaultOpen?: boolean;
  /** 从首页快速输入框带入的初始提示词 */
  initialPrompt?: string;
  /** 当前规划 ID（编辑已有计划时存在）；用于按规划隔离聊天记录 */
  packetId?: string | null;
  /** Id of the plan loaded in the editor; tells a first save apart from opening another plan */
  savedPacketId?: string | number | null;
  /** Position overrides for the floating button, so the page can keep it clear of its own panels */
  buttonClassName?: string;
}

// ─── 聊天记录本地持久化 ───────────────────────────────────────────────────────
// 按 packetId 分别存储，新建未保存的计划用 "new" 作为 key。
const CHAT_STORAGE_PREFIX = "planpingo:ai-chat:";

function chatStorageKey(packetId?: string | null): string {
  return `${CHAT_STORAGE_PREFIX}${packetId ?? "new"}`;
}

// 读取除欢迎语之外的历史对话（欢迎语始终在运行时按当前语言重新生成）
function loadStoredConversation(key: string): ChatMessage[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as ChatMessage[];
  } catch {
    /* 损坏的数据忽略即可 */
  }
  return null;
}

function buildInitialMessages(key: string, welcome: string): ChatMessage[] {
  const convo = loadStoredConversation(key);
  return convo
    ? [{ role: "assistant", content: welcome }, ...convo]
    : [{ role: "assistant", content: welcome }];
}

const PLACE_TYPE_TO_MARKER: Record<string, string> = {
  scenic: "studio",
  restaurant: "restaurant",
  hotel: "town-hall",
  shopping: "shopping",
  transport: "airport",
  nature: "forest",
};

function getMarkerType(type: string): string {
  return PLACE_TYPE_TO_MARKER[type?.toLowerCase()] || "star";
}

// 当前后端模型（DeepSeek）不支持图片 base64 输入，暂时关闭上传截图功能。
// 待换回支持多模态的模型后改为 true 即可恢复。
const IMAGE_UPLOAD_ENABLED = false;

function routeToTracks(suggestion: RouteSuggestion): DayTrack[] {
  return suggestion.days.map((day, i) => ({
    day: `Day ${i + 1}`,
    dayText: day.dayText || `Day ${i + 1}`,
    description: day.description || "",
    markers: day.places.map((place) => ({
      id: "",
      type: getMarkerType(place.type),
      title: place.name,
      description: place.description || "",
      imgs: [],
      refUrls: [],
      location: {
        lng: String(place.lng),
        lat: String(place.lat),
      },
    })),
  }));
}

const RouteSuggestionCard: React.FC<{
  suggestion: RouteSuggestion;
  onApply: () => void;
  onDismiss: () => void;
  t: ReturnType<typeof useTranslation>;
}> = ({ suggestion, onApply, onDismiss, t }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50 overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-purple-500 flex-shrink-0" />
          <span className="font-semibold text-purple-800 text-sm">
            {t.aiPlannerRouteSuggestion} · {suggestion.days.length} {t.aiPlannerDay}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-purple-600 flex-shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-purple-600 flex-shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-3">
          {suggestion.days.map((day, i) => (
            <div key={i} className="rounded-lg bg-white p-3">
              <p className="font-medium text-purple-900 text-sm mb-1">{day.dayText}</p>
              {day.description && (
                <p className="text-xs text-gray-500 mb-2">{day.description}</p>
              )}
              <div className="space-y-1">
                {day.places.map((place, j) => (
                  <div key={j}>
                    {place.travelTime && (
                      <div className="flex items-center gap-1.5 pl-1 py-1">
                        <div className="w-px h-4 bg-purple-200 ml-1.5" />
                        <span className="text-xs text-purple-700">{place.travelTime}</span>
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-purple-100 text-purple-600 text-xs flex items-center justify-center flex-shrink-0 font-bold">
                        {j + 1}
                      </span>
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-gray-800">{place.name}</span>
                        {place.description && (
                          <p className="text-xs text-gray-500 line-clamp-1">{place.description}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 px-4 pb-4">
        <Button
          size="sm"
          onClick={onApply}
          className="flex-1 bg-purple-600 hover:bg-purple-700 text-white border-0"
        >
          {t.aiPlannerApplyRoute}
        </Button>
        <Button size="sm" variant="outline" onClick={onDismiss} className="flex-shrink-0 active:scale-95 transition-all duration-200">
          {t.aiPlannerDismiss}
        </Button>
      </div>
    </div>
  );
};

const AiPlanner: React.FC<Props> = ({
  onApplyRoute,
  currentTracksCount,
  currentItinerary,
  defaultOpen = false,
  initialPrompt = "",
  packetId,
  savedPacketId,
  buttonClassName,
}) => {
  const { language } = useLanguageStore();
  const t = useTranslation(language);

  const storageKey = chatStorageKey(packetId);

  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    buildInitialMessages(storageKey, t.aiPlannerWelcome)
  );
  const [input, setInput] = useState(initialPrompt);
  const [isLoading, setIsLoading] = useState(false);
  const [progressLog, setProgressLog] = useState<string[]>([]);
  const [pendingRoute, setPendingRoute] = useState<RouteSuggestion | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [dismissedRoutes, setDismissedRoutes] = useState<Set<number>>(new Set());
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (defaultOpen) setIsOpen(true);
    if (initialPrompt) {
      setIsOpen(true);
      setInput(initialPrompt);
    }
  }, [defaultOpen, initialPrompt]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const prevStorageKeyRef = useRef(storageKey);

  // 切换到另一个规划（packetId 变化）时，中断旧流并加载该规划的历史对话
  useEffect(() => {
    const prevKey = prevStorageKeyRef.current;
    prevStorageKeyRef.current = storageKey;

    // First save of a new plan: same conversation, it only got an id. Move it instead of resetting,
    // and let a reply that is still streaming finish.
    if (
      prevKey === chatStorageKey(null) &&
      packetId &&
      savedPacketId != null &&
      String(savedPacketId) === String(packetId)
    ) {
      try {
        const draft = window.localStorage.getItem(prevKey);
        if (draft) window.localStorage.setItem(storageKey, draft);
        window.localStorage.removeItem(prevKey);
      } catch {
        /* ignore */
      }
      return;
    }

    streamAbortRef.current?.abort();
    setIsLoading(false);
    setProgressLog([]);
    setMessages(buildInitialMessages(storageKey, t.aiPlannerWelcome));
    setDismissedRoutes(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // 持久化对话到 localStorage（跳过流式进行中的中间态，避免存入半截消息）
  useEffect(() => {
    if (typeof window === "undefined" || isLoading) return;
    try {
      const convo = messages
        .slice(1) // 去掉欢迎语，运行时按语言重新生成
        .filter((m) => !m.isStreaming)
        .map(({ isStreaming, ...rest }) => rest);
      if (convo.length === 0) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(convo));
      }
    } catch {
      /* 配额满或隐私模式等情况静默忽略 */
    }
  }, [messages, isLoading, storageKey]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX = 1024;
      let { width, height } = img;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round((height * MAX) / width); width = MAX; }
        else { width = Math.round((width * MAX) / height); height = MAX; }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
      setPendingImage(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.src = objectUrl;
  };

  const sendMessage = async (overrideContent?: string) => {
    const content = (overrideContent ?? input).trim();
    if (!content && !pendingImage) return;
    if (isLoading) return;

    const imageBase64 = pendingImage;
    const userMessage: ChatMessage = {
      role: "user",
      content: content || "请根据图片内容规划旅行路线",
      imageBase64: imageBase64 ?? undefined,
    };
    const nextMessages = [...messages, userMessage];
    setMessages([...nextMessages, { role: "assistant", content: "", isStreaming: true }]);
    if (!overrideContent) setInput("");
    setPendingImage(null);
    setIsLoading(true);
    setProgressLog([]);

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const payload = {
      messages: nextMessages
        .filter((m) => m.role !== "assistant" || m !== messages[0])
        .map((m) => {
          if (m.role === "user" && m.imageBase64) {
            const parts: object[] = [];
            if (m.content) {
              parts.push({ type: "text", text: m.content });
            }
            parts.push({ type: "image_url", image_url: { url: m.imageBase64 } });
            return { role: m.role, content: parts };
          }
          return { role: m.role, content: m.content };
        }),
      ...(currentItinerary && currentTracksCount > 0
        ? {
            currentItinerary: currentItinerary.map((d) => ({
              dayText: d.dayText,
              description: d.description,
              markers: (d.markers || []).map((m) => ({
                title: m.title,
                type: m.type,
                description: m.description,
              })),
            })),
          }
        : {}),
    };

    try {
      const token = useAuthStore.getState().token;
      const response = await fetch(`${API_BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 401) {
        window.dispatchEvent(new Event("auth-unauthorized"));
        throw new HttpError(401, "Unauthorized");
      }

      if (!response.ok) {
        throw new HttpError(response.status, `HTTP error! status: ${response.status}`);
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let textContent = "";
      let routeSuggestion: RouteSuggestion | null = null;

      outer: while (true) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";

        for (const block of blocks) {
          const line = block.trim();
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6);

          let event: any;
          try {
            event = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (event.type === "text") {
            textContent += event.content;
            setMessages((prev) => {
              const updated = [...prev];
              updated[updated.length - 1] = {
                role: "assistant",
                content: textContent,
                isStreaming: true,
              };
              return updated;
            });
          } else if (event.type === "stage" || event.type === "progress") {
            setProgressLog((prev) => [...prev, event.message].slice(-8));
          } else if (event.type === "route") {
            routeSuggestion = event.routeSuggestion ?? null;
          } else if (event.type === "error") {
            const errStatus = event.status ?? 500;
            throw new HttpError(errStatus, event.message ?? "Unknown error");
          } else if (event.type === "done") {
            break outer;
          }
        }
      }

      if (controller.signal.aborted) return;

      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: "assistant",
          content: textContent || t.aiPlannerError,
          isStreaming: false,
          routeSuggestion,
        };
        return updated;
      });
    } catch (err: any) {
      if (err?.name === "AbortError" || controller.signal.aborted) return;
      const errStatus = (err as any)?.status;
      const errMessage =
        errStatus === 503
          ? t.aiPlannerConfigMissing
          : errStatus === 401
          ? t.authenticationFailed
          : t.aiPlannerError;
      setMessages((prev) => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        if (last?.isStreaming) {
          updated[updated.length - 1] = { role: "assistant", content: errMessage, isStreaming: false };
        } else {
          updated.push({ role: "assistant", content: errMessage });
        }
        return updated;
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        setProgressLog([]);
      }
    }
  };

  const handleStopStream = () => {
    streamAbortRef.current?.abort();
    setIsLoading(false);
    setProgressLog([]);
    setMessages((prev) => {
      const updated = [...prev];
      const last = updated[updated.length - 1];
      if (last?.isStreaming) {
        updated[updated.length - 1] = {
          ...last,
          content:
            last.content ||
            (language === "zh" ? "已停止生成。" : "Generation stopped."),
          isStreaming: false,
        };
      }
      return updated;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleApplyRoute = (suggestion: RouteSuggestion) => {
    setPendingRoute(suggestion);
    setShowConfirm(true);
  };

  const handleConfirmApply = (mode: "replace" | "append" = "replace") => {
    if (!pendingRoute) return;
    const tracks = routeToTracks(pendingRoute);
    onApplyRoute(tracks, mode);
    setShowConfirm(false);
    setPendingRoute(null);
    setIsOpen(false);
  };

  const handleDismissRoute = (msgIndex: number) => {
    setDismissedRoutes((prev) => {
      const next = new Set(prev);
      next.add(msgIndex);
      return next;
    });
  };

  const handleClearChat = () => {
    if (isLoading) return;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
    }
    setMessages([{ role: "assistant", content: t.aiPlannerWelcome }]);
    setDismissedRoutes(new Set());
    setShowClearConfirm(false);
  };

  return (
    <>
      {/* Floating AI Button */}
      <button
        onClick={() => setIsOpen(true)}
        className={cn(
          "fixed z-40 flex items-center gap-2 px-4 py-3 rounded-full shadow-lg",
          "bg-purple-600 hover:bg-purple-700 text-white active:scale-95 transition-all duration-300 ease-out",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "bottom-6 right-4 md:right-6",
          buttonClassName,
          isOpen && "hidden"
        )}
        title={t.aiPlannerTitle}
        aria-label={t.aiPlannerTitle}
      >
        <Sparkles className="h-5 w-5" />
        <span className="text-sm font-semibold hidden sm:inline">{t.aiPlanner}</span>
      </button>

      {/* AI Planner Panel */}
      {isOpen && (
        <>
          {/* Mobile backdrop */}
          <div
            className="fixed inset-0 bg-black/40 z-40 md:hidden"
            onClick={() => setIsOpen(false)}
          />

          <div
            className={cn(
              "fixed z-50 bg-white flex flex-col shadow-2xl",
              "bottom-0 left-0 right-0 rounded-t-2xl max-h-[85vh]",
              "md:bottom-4 md:right-4 md:left-auto md:rounded-2xl md:w-[380px] md:max-h-[calc(100vh-5rem)]"
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{t.aiPlannerTitle}</p>
                  <p className="text-gray-500 text-xs">{t.aiPlannerSubtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {messages.length > 1 && (
                  <button
                    onClick={() => setShowClearConfirm(true)}
                    disabled={isLoading}
                    className="w-8 h-8 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors disabled:opacity-40"
                    title={language === "zh" ? "清空对话" : "Clear chat"}
                    aria-label={language === "zh" ? "清空对话" : "Clear chat"}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsOpen(false)}
                  aria-label={language === "zh" ? "关闭" : "Close"}
                  className="w-8 h-8 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4 min-h-0">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex gap-2",
                    msg.role === "user" ? "flex-row-reverse" : "flex-row"
                  )}
                >
                  {/* Avatar */}
                  <div
                    className={cn(
                      "w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5",
                      msg.role === "user"
                        ? "bg-purple-600"
                        : "bg-purple-50"
                    )}
                  >
                    {msg.role === "user" ? (
                      <User className="h-4 w-4 text-white" />
                    ) : (
                      <Bot className="h-4 w-4 text-purple-600" />
                    )}
                  </div>

                  <div
                    className={cn(
                      "flex-1 min-w-0",
                      msg.role === "user" && "flex flex-col items-end"
                    )}
                  >
                    {/* Typing / streaming bubble */}
                    {msg.isStreaming && !msg.content ? (
                      <div className="bg-gray-100 rounded-2xl rounded-tl-sm px-4 py-3 inline-block min-w-[160px] max-w-[280px]">
                        {progressLog.length === 0 ? (
                          <div className="flex gap-1 items-center">
                            <div className="w-2 h-2 rounded-full bg-purple-400 animate-bounce [animation-delay:0ms]" />
                            <div className="w-2 h-2 rounded-full bg-purple-400 animate-bounce [animation-delay:150ms]" />
                            <div className="w-2 h-2 rounded-full bg-purple-400 animate-bounce [animation-delay:300ms]" />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {progressLog.slice(-5).map((entry, i, arr) => {
                              const isCurrent = i === arr.length - 1;
                              return (
                                <div
                                  key={i}
                                  className={cn(
                                    "flex items-center gap-1.5 text-xs leading-snug",
                                    isCurrent
                                      ? "text-purple-700 font-medium"
                                      : "text-gray-500"
                                  )}
                                >
                                  <span className="flex-1">{entry}</span>
                                  {isCurrent && (
                                    <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse flex-shrink-0" />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "rounded-2xl px-3 py-2 text-sm leading-relaxed max-w-[90%]",
                          msg.role === "user"
                            ? "bg-purple-600 text-white rounded-tr-sm"
                            : "bg-gray-100 text-gray-800 rounded-tl-sm"
                        )}
                      >
                        {msg.role === "assistant" ? (
                          <div className="prose prose-sm max-w-none
                            prose-p:my-1 prose-p:leading-relaxed
                            prose-headings:font-semibold prose-headings:my-2
                            prose-h1:text-base prose-h2:text-sm prose-h3:text-sm
                            prose-ul:my-1 prose-ul:pl-4 prose-ol:my-1 prose-ol:pl-4
                            prose-li:my-0.5
                            prose-strong:font-semibold prose-strong:text-gray-900
                            prose-code:text-purple-700 prose-code:bg-purple-50 prose-code:px-1 prose-code:rounded prose-code:text-xs
                            prose-hr:my-2
                            [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                            <LazyMarkdown content={msg.content} />
                            {msg.isStreaming && (
                              <span className="inline-block w-[3px] h-[1em] bg-purple-500 ml-1 rounded-sm animate-pulse align-text-bottom" />
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {msg.imageBase64 && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={msg.imageBase64}
                                alt="攻略截图"
                                className="max-w-full rounded-xl object-cover max-h-48"
                              />
                            )}
                            {msg.content && msg.content !== "请根据图片内容规划旅行路线" && (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Route suggestion card */}
                    {msg.role === "assistant" &&
                      msg.routeSuggestion &&
                      !msg.isStreaming &&
                      !dismissedRoutes.has(i) && (
                        <div className="w-full">
                          <RouteSuggestionCard
                            suggestion={msg.routeSuggestion}
                            onApply={() => handleApplyRoute(msg.routeSuggestion!)}
                            onDismiss={() => handleDismissRoute(i)}
                            t={t}
                          />
                        </div>
                      )}
                  </div>
                </div>
              ))}

              {/* Quick-start prompt chips when chat is fresh */}
              {messages.length === 1 && !isLoading && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(currentTracksCount > 0
                    ? language === "zh"
                      ? [
                          "优化当前行程顺序，少走回头路",
                          "给第1天补充一家附近口碑川菜/特色餐厅",
                          "帮我把行程扩充为3天深度游",
                        ]
                      : [
                          "Optimize my current itinerary order",
                          "Suggest a great local dinner spot for Day 1",
                          "Extend this trip by 1 more day",
                        ]
                    : language === "zh"
                    ? [
                        "规划成都2日美食与文化游（驾车）",
                        "规划北京3日历史经典游（公共交通）",
                        "规划杭州周末西湖漫步（步行）",
                      ]
                    : [
                        "2-day Chengdu food & culture trip (driving)",
                        "3-day Beijing classic history trip (transit)",
                        "Weekend Hangzhou West Lake walk (walking)",
                      ]
                  ).map((promptText, idx) => (
                    <button
                      key={idx}
                      onClick={() => sendMessage(promptText)}
                      className="inline-flex items-center gap-1.5 text-left text-xs px-3 py-1.5 rounded-full bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 transition-colors"
                    >
                      <Sparkles className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      {promptText}
                    </button>
                  ))}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="flex-shrink-0 p-3 border-t border-gray-100">
              {/* Image preview */}
              {IMAGE_UPLOAD_ENABLED && pendingImage && (
                <div className="relative mb-2 inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pendingImage}
                    alt="待上传截图"
                    className="h-20 rounded-xl object-cover border border-purple-200"
                  />
                  <button
                    onClick={() => setPendingImage(null)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-700 text-white flex items-center justify-center hover:bg-gray-900 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
              <div className="flex gap-2 items-end">
                {/* Hidden file input + upload button (DeepSeek 不支持图片，已关闭) */}
                {IMAGE_UPLOAD_ENABLED && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageSelect}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isLoading}
                      className={cn(
                        "h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0 border transition-all duration-200",
                        pendingImage
                          ? "border-purple-400 bg-purple-50 text-purple-600"
                          : "border-gray-200 text-gray-400 hover:border-purple-300 hover:text-purple-500"
                      )}
                      title="上传攻略截图"
                    >
                      <ImageIcon className="h-4 w-4" />
                    </button>
                  </>
                )}
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={IMAGE_UPLOAD_ENABLED && pendingImage ? "描述需求，或直接发送让 AI 识别截图…" : t.aiPlannerPlaceholder}
                  rows={2}
                  className="flex-1 resize-none text-sm rounded-xl border-gray-200 focus:border-purple-300 focus:ring-purple-200 min-h-[52px] max-h-[120px] transition-all duration-200"
                  disabled={isLoading}
                />
                {isLoading ? (
                  <Button
                    onClick={handleStopStream}
                    className="h-10 w-10 rounded-xl p-0 bg-red-500 hover:bg-red-600 text-white border-0 flex-shrink-0 active:scale-95 transition-all duration-200"
                    title={language === "zh" ? "停止生成" : "Stop generating"}
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </Button>
                ) : (
                  <Button
                    onClick={() => sendMessage()}
                    disabled={!input.trim() && !pendingImage}
                    className="h-10 w-10 rounded-xl p-0 bg-purple-600 hover:bg-purple-700 text-white border-0 flex-shrink-0 active:scale-95 transition-all duration-200"
                    aria-label={language === "zh" ? "发送" : "Send"}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Confirm Apply Dialog */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent className="sm:max-w-[400px] mx-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-500" />
              {t.aiPlannerConfirmTitle}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-sm text-gray-600">
            {currentTracksCount > 0
              ? t.aiPlannerConfirmReplace
              : t.aiPlannerConfirmAppend}
          </div>
          {pendingRoute && (
            <div className="rounded-lg bg-purple-50 p-3 text-sm space-y-1">
              {pendingRoute.days.map((day, i) => (
                <div key={i} className="flex items-center gap-2 text-purple-800">
                  <span className="font-medium">{day.dayText}</span>
                  <span className="text-purple-700 text-xs">
                    · {day.places.length} {t.aiPlannerPlaces}
                  </span>
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <Button
              variant="outline"
              onClick={() => setShowConfirm(false)}
              className="flex-1"
            >
              {t.cancel}
            </Button>
            {currentTracksCount > 0 && (
              <Button
                variant="outline"
                onClick={() => handleConfirmApply("append")}
                className="flex-1 border-purple-300 text-purple-700 hover:bg-purple-50"
              >
                {language === "zh" ? "追加到末尾" : "Append Days"}
              </Button>
            )}
            <Button
              onClick={() => handleConfirmApply("replace")}
              className="flex-1 bg-purple-600 hover:bg-purple-700 text-white border-0"
            >
              {currentTracksCount > 0
                ? language === "zh"
                  ? "覆盖当前行程"
                  : "Replace Current"
                : t.aiPlannerConfirmBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Clear Chat Dialog */}
      <Dialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
        <DialogContent className="sm:max-w-[400px] mx-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-red-500" />
              {language === "zh" ? "清空对话" : "Clear chat"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-sm text-gray-600">
            {language === "zh"
              ? "确定要清空当前规划的全部聊天记录吗？此操作无法撤销。"
              : "Clear all chat history for this plan? This cannot be undone."}
          </div>
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <Button
              variant="outline"
              onClick={() => setShowClearConfirm(false)}
              className="flex-1"
            >
              {t.cancel}
            </Button>
            <Button
              onClick={handleClearChat}
              className="flex-1 bg-red-500 hover:bg-red-600 text-white border-0"
            >
              {language === "zh" ? "清空" : "Clear"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AiPlanner;
