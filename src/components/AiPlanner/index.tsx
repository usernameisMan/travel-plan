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
import Link from "next/link";
import { Sparkles, Send, X, ChevronDown, ChevronUp, MapPin, ImageIcon, Trash2, Square, RotateCcw, Loader2, Coins } from "lucide-react";
import { LazyMarkdown } from "./LazyMarkdown";
import { MAX_CHAT_IMAGES, prepareChatImage, type ChatImage } from "./chatImages";
import { readChatStream } from "./chatStream";
import { toast } from "@/components/ui/toaster";
import { API_BASE_URL, HttpError, refreshSession } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";
import { useTranslation } from "@/lib/i18n";
import { dayCount } from "@/components/route-viewer/format";
import { DayTrack } from "@/components/traveTracks/Track";
import {
  AI_QUOTA_CHANGED_EVENT,
  canChat,
  exchangeCreditsForAiPoints,
  fetchAiQuota,
  type AiQuota,
  type AiRoundUsage,
} from "@/lib/aiQuota";
import { normalizePlaceType } from "@/lib/placeTypes";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Full-size images, kept in memory only so a failed message can be sent again */
  images?: string[];
  /** Small copies shown in the chat and kept across reloads */
  thumbs?: string[];
  /** What the AI read from the images; later turns send this instead of the images */
  imageText?: string;
  routeSuggestion?: RouteSuggestion | null;
  isStreaming?: boolean;
  /** "failed": content is only a notice, not a reply. "interrupted": content is a partial reply. */
  status?: "failed" | "interrupted";
  /** AI points this reply used; absent for free rounds */
  pointsUsed?: number;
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
  /** Show the button's text on phones too, e.g. while the route is still empty and AI is a likely start */
  showButtonLabel?: boolean;
  /** Tells the page when the panel opens or closes, so it can hide its own floating buttons */
  onOpenChange?: (open: boolean) => void;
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

// The server sends a heartbeat every 10 seconds, so a silent minute means the connection is gone
const STREAM_STALL_MS = 60_000;
/** Typing limit; the server accepts up to 8000 so pasted guides still fit */
const MAX_INPUT_CHARS = 2000;
/** Credit amounts offered for exchange in the chat panel */
const EXCHANGE_OPTIONS = [1, 5];

function toStoredMessage({ images, isStreaming, ...rest }: ChatMessage): ChatMessage {
  return rest;
}

function toRequestText(message: ChatMessage, imageOnlyPrompt: string): string {
  const text = message.content || (message.thumbs?.length ? imageOnlyPrompt : "");
  return message.imageText ? `${text}\n\n【图片识别内容】\n${message.imageText}` : text;
}

function routeToTracks(suggestion: RouteSuggestion): DayTrack[] {
  return suggestion.days.map((day, i) => ({
    day: `Day ${i + 1}`,
    dayText: day.dayText || `Day ${i + 1}`,
    description: day.description || "",
    markers: day.places.map((place) => ({
      id: "",
      type: normalizePlaceType(place.type),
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
  const { language } = useLanguageStore();

  return (
    <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50 overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-brand-500 flex-shrink-0" />
          <span className="font-semibold text-brand-800 text-sm">
            {t.aiPlannerRouteSuggestion} · {dayCount(suggestion.days.length, language === "zh")}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-brand-600 flex-shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-brand-600 flex-shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-3">
          {suggestion.days.map((day, i) => (
            <div key={i} className="rounded-lg bg-white p-3">
              <p className="font-medium text-brand-900 text-sm mb-1">{day.dayText}</p>
              {day.description && (
                <p className="text-xs text-gray-500 mb-2">{day.description}</p>
              )}
              <div className="space-y-1">
                {day.places.map((place, j) => (
                  <div key={j}>
                    {place.travelTime && (
                      <div className="flex items-center gap-1.5 pl-1 py-1">
                        <div className="w-px h-4 bg-brand-200 ml-1.5" />
                        <span className="text-xs text-brand-700">{place.travelTime}</span>
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-brand-100 text-brand-600 text-xs flex items-center justify-center flex-shrink-0 font-bold">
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
          className="flex-1 bg-brand-600 hover:bg-brand-700 text-white border-0"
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
  showButtonLabel = false,
  onOpenChange,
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
  const [pendingImages, setPendingImages] = useState<ChatImage[]>([]);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [showQuotaPanel, setShowQuotaPanel] = useState(false);
  const [exchanging, setExchanging] = useState<number | null>(null);
  // Credits are spent only after the user confirms the amount and the balance afterwards
  const [exchangeToConfirm, setExchangeToConfirm] = useState<number | null>(null);

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    onOpenChangeRef.current?.(isOpen);
  }, [isOpen]);

  const loadQuota = React.useCallback(async (): Promise<AiQuota | null> => {
    // Signed-out visitors have no allowance to show; the server still decides on every message
    if (!useAuthStore.getState().token) return null;
    try {
      const next = await fetchAiQuota();
      setQuota(next);
      if (canChat(next)) setShowQuotaPanel(false);
      return next;
    } catch (err) {
      console.warn("Could not load the AI allowance:", err);
      return null;
    }
  }, []);

  /**
   * Whether a message may be sent. A stale "out of chats" (past midnight, points added in another tab)
   * is checked again before blocking.
   */
  const ensureCanChat = async (): Promise<boolean> => {
    if (canChat(quota)) return true;
    const fresh = await loadQuota();
    if (canChat(fresh)) return true;
    setShowQuotaPanel(true);
    return false;
  };

  useEffect(() => {
    if (isOpen) loadQuota();
  }, [isOpen, loadQuota]);

  useEffect(() => {
    window.addEventListener(AI_QUOTA_CHANGED_EVENT, loadQuota);
    return () => window.removeEventListener(AI_QUOTA_CHANGED_EVENT, loadQuota);
  }, [loadQuota]);

  const handleExchange = async (credits: number) => {
    setExchangeToConfirm(null);
    setExchanging(credits);
    try {
      const result = await exchangeCreditsForAiPoints(credits);
      toast.success(
        language === "zh" ? `已兑换 ${result.pointsAdded} AI 点数` : `Added ${result.pointsAdded} AI points`
      );
      await loadQuota();
    } catch (err) {
      console.error("AI points exchange failed:", err);
      toast.error(
        err instanceof HttpError && err.status === 402
          ? language === "zh"
            ? "积分不足，请先购买积分"
            : "Not enough credits. Buy credits first"
          : language === "zh"
          ? "兑换失败，积分未扣除"
          : "Exchange failed. No credits were used"
      );
    } finally {
      setExchanging(null);
    }
  };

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
      streamAbortRef.current = null;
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
    streamAbortRef.current = null;
    setIsLoading(false);
    setProgressLog([]);
    setPendingImages([]);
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
        .map(toStoredMessage);
      if (convo.length === 0) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(convo));
      }
    } catch {
      /* 配额满或隐私模式等情况静默忽略 */
    }
  }, [messages, isLoading, storageKey]);

  const addImages = async (files: File[]) => {
    const room = MAX_CHAT_IMAGES - pendingImages.length;
    if (files.length > room) {
      toast.info(
        language === "zh"
          ? `每条消息最多发送 ${MAX_CHAT_IMAGES} 张图片`
          : `You can send up to ${MAX_CHAT_IMAGES} images per message`
      );
    }
    const accepted = files.slice(0, room);
    if (accepted.length === 0) return;

    setIsReadingFiles(true);
    const results = await Promise.allSettled(accepted.map(prepareChatImage));
    const ready = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    setPendingImages((prev) => [...prev, ...ready].slice(0, MAX_CHAT_IMAGES));
    setIsReadingFiles(false);

    if (ready.length < accepted.length) {
      toast.error(
        language === "zh"
          ? "有图片无法读取，请换成 JPG 或 PNG 后再试"
          : "Some images could not be read. Try JPG or PNG"
      );
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    addImages(files);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    // Office apps attach a picture of copied text; keep the text in that case
    if (files.length === 0 || e.clipboardData.types.includes("text/rtf")) return;
    e.preventDefault();
    if (!isReadingFiles) addImages(files);
  };

  const updateLastMessage = (patch: Partial<ChatMessage>) =>
    setMessages((prev) => [...prev.slice(0, -1), { ...prev[prev.length - 1], ...patch }]);

  /** Asks for a reply to `history`, which starts with the welcome message and ends with the user's message */
  const requestReply = async (history: ChatMessage[]) => {
    const zh = language === "zh";
    setMessages([...history, { role: "assistant", content: "", isStreaming: true }]);
    setIsLoading(true);
    setProgressLog([]);

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    // Stopping, switching plans and unmounting all release the ref; this request must then stay quiet
    const isCurrent = () => streamAbortRef.current === controller;

    let stalled = false;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const resetStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        stalled = true;
        controller.abort();
      }, STREAM_STALL_MS);
    };

    const imageOnlyPrompt = zh ? "请根据图片内容规划旅行路线" : "Plan a trip based on these images";
    const conversation = history.slice(1).filter((m) => m.status !== "failed");
    const lastRoute = [...conversation].reverse().find((m) => m.routeSuggestion)?.routeSuggestion;
    const payload = {
      messages: conversation.map((m, i) => {
        // Some providers reject empty messages, and a reply can consist of a route alone
        const text = toRequestText(m, imageOnlyPrompt) || "已生成路线。";
        const isLatest = i === conversation.length - 1;
        if (!isLatest || m.imageText || !m.images?.length) return { role: m.role, content: text };
        return {
          role: m.role,
          content: [
            { type: "text", text },
            ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
          ],
        };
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
                lng: m.location?.lng,
                lat: m.location?.lat,
              })),
            })),
          }
        : {}),
      ...(lastRoute ? { lastRoute } : {}),
    };

    let textContent = "";
    let routeSuggestion: RouteSuggestion | null = null;

    try {
      resetStallTimer();
      const send = (token: string | null) =>
        fetch(`${API_BASE_URL}/api/ai/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      let response = await send(useAuthStore.getState().token);
      if (response.status === 401) {
        const freshToken = await refreshSession();
        if (freshToken) response = await send(freshToken);
      }

      if (response.status === 401) {
        window.dispatchEvent(new Event("auth-unauthorized"));
        throw new HttpError(401, "Unauthorized");
      }

      if (!response.ok || !response.body) {
        throw new HttpError(response.status, `HTTP error! status: ${response.status}`);
      }

      const completed = await readChatStream(
        response.body,
        (event) => {
          if (!isCurrent()) return;
          if (event.type === "text") {
            textContent += event.content;
            updateLastMessage({ content: textContent });
          } else if (event.type === "stage" || event.type === "progress") {
            setProgressLog((prev) => [...prev, event.message].slice(-8));
          } else if (event.type === "image_text") {
            // The user's message sits right before the reply being streamed
            setMessages((prev) =>
              prev.map((m, i) => (i === prev.length - 2 ? { ...m, imageText: event.content } : m))
            );
          } else if (event.type === "route") {
            routeSuggestion = event.routeSuggestion ?? null;
            updateLastMessage({ routeSuggestion });
          } else if (event.type === "usage") {
            const usage = event as AiRoundUsage;
            setQuota((prev) => (prev ? { ...prev, freeLeft: usage.freeLeft, points: usage.points } : prev));
            if (usage.mode === "paid" && usage.pointsUsed > 0) updateLastMessage({ pointsUsed: usage.pointsUsed });
          } else if (event.type === "error") {
            throw new HttpError(event.status ?? 500, event.message ?? "Unknown error", event);
          }
        },
        resetStallTimer
      );

      if (!isCurrent()) return;
      if (!completed || (!textContent && !routeSuggestion)) throw new Error("The reply ended early");
      updateLastMessage({ content: textContent, isStreaming: false });
    } catch (err: any) {
      if (!isCurrent()) return;
      console.error("AI chat failed:", stalled ? "no data from the server" : err);

      // The route is complete once it arrives; only the closing summary was lost
      if (routeSuggestion) {
        updateLastMessage({ content: textContent, isStreaming: false });
        return;
      }
      if (textContent) {
        updateLastMessage({ content: textContent, isStreaming: false, status: "interrupted" });
        return;
      }

      const httpStatus = err instanceof HttpError ? err.status : undefined;
      if (httpStatus === 402) {
        const exhausted = (err as HttpError).body?.quota as Omit<AiQuota, "credits" | "maxExchangeCredits"> | undefined;
        if (exhausted) setQuota((prev) => (prev ? { ...prev, ...exhausted } : prev));
        setShowQuotaPanel(true);
        loadQuota();
      }
      const notice =
        httpStatus === 402
          ? zh
            ? "今天的免费次数已用完，AI 点数也不够了。兑换点数后点「重试」即可继续。"
            : "Today's free chats are used up and you are out of AI points. Add points, then tap Try again."
          : (httpStatus === 400 || httpStatus === 413) && err instanceof HttpError && err.message
          ? err.message
          : httpStatus === 503
          ? t.aiPlannerConfigMissing
          : httpStatus === 401
          ? t.authenticationFailed
          : httpStatus === 422
          ? zh
            ? "图片暂时无法识别，请改用文字描述，或稍后重试。"
            : "The images could not be read. Describe them in text, or try again later."
          : httpStatus === 413
          ? zh
            ? "图片太大，请减少图片数量后重新发送。"
            : "The images are too large. Send fewer images."
          : stalled || httpStatus === 504
          ? zh
            ? "AI 响应超时，请重试。"
            : "The AI took too long to respond. Please try again."
          : t.aiPlannerError;
      updateLastMessage({ content: notice, isStreaming: false, status: "failed" });
    } finally {
      clearTimeout(stallTimer);
      if (isCurrent()) {
        streamAbortRef.current = null;
        setIsLoading(false);
        setProgressLog([]);
      }
    }
  };

  const sendMessage = (presetText?: string, quotaChecked = false) => {
    const content = (presetText ?? input).trim();
    if (isLoading || isReadingFiles || (!content && pendingImages.length === 0)) return;
    // Looks out of chats and points: check again, and if so keep the draft and offer an exchange
    if (!quotaChecked && !canChat(quota)) {
      ensureCanChat().then((ok) => ok && sendMessage(presetText, true));
      return;
    }

    const userMessage: ChatMessage = { role: "user", content };
    if (pendingImages.length > 0) {
      userMessage.images = pendingImages.map((image) => image.full);
      userMessage.thumbs = pendingImages.map((image) => image.thumb);
    }
    if (presetText === undefined) setInput("");
    setPendingImages([]);
    requestReply([...messages, userMessage]);
  };

  // A message whose images were lost on reload cannot be sent again as it was
  const lastMessage = messages[messages.length - 1];
  const lastQuestion = messages[messages.length - 2];
  const canRetry =
    !isLoading &&
    Boolean(lastMessage.status) &&
    lastQuestion?.role === "user" &&
    (!lastQuestion.thumbs?.length || Boolean(lastQuestion.images?.length || lastQuestion.imageText));

  const handleStopStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsLoading(false);
    setProgressLog([]);
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (!last?.isStreaming) return prev;
      const stopped: ChatMessage = { ...last, isStreaming: false };
      if (!last.routeSuggestion) {
        stopped.status = last.content ? "interrupted" : "failed";
        stopped.content = last.content || (language === "zh" ? "已停止生成。" : "Generation stopped.");
      }
      return [...prev.slice(0, -1), stopped];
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
        data-nav-hide
        onClick={() => setIsOpen(true)}
        className={cn(
          "fixed z-40 flex items-center gap-2 px-4 py-3 rounded-full shadow-lg",
          "bg-brand-600 hover:bg-brand-700 text-white active:scale-95 transition-all duration-300 ease-out",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "bottom-6 right-4 md:right-6",
          buttonClassName,
          isOpen && "hidden"
        )}
        title={t.aiPlannerTitle}
        aria-label={t.aiPlannerTitle}
      >
        <Sparkles className="h-5 w-5" aria-hidden="true" />
        <span className={cn("text-sm font-semibold", !showButtonLabel && "hidden sm:inline")}>{t.aiPlanner}</span>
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
              "bottom-0 left-0 right-0 rounded-t-2xl max-h-[85vh] supports-[height:1dvh]:max-h-[85dvh]",
              "md:bottom-4 md:right-4 md:left-auto md:rounded-2xl md:w-[380px] md:max-h-[calc(100vh-5rem)] supports-[height:1dvh]:md:max-h-[calc(100dvh-5rem)]"
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center flex-shrink-0">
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
                    className="tap-area w-8 h-8 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors disabled:opacity-40"
                    title={language === "zh" ? "清空对话" : "Clear chat"}
                    aria-label={language === "zh" ? "清空对话" : "Clear chat"}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsOpen(false)}
                  aria-label={language === "zh" ? "关闭" : "Close"}
                  className="tap-area w-8 h-8 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center transition-colors"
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
                            <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce motion-reduce:animate-none [animation-delay:0ms]" />
                            <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce motion-reduce:animate-none [animation-delay:150ms]" />
                            <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce motion-reduce:animate-none [animation-delay:300ms]" />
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
                                      ? "text-brand-700 font-medium"
                                      : "text-gray-500"
                                  )}
                                >
                                  <span className="flex-1">{entry}</span>
                                  {isCurrent && (
                                    <div className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : msg.role === "assistant" && !msg.content ? null : (
                      <div
                        className={cn(
                          "rounded-2xl px-3 py-2 text-sm leading-relaxed max-w-[90%]",
                          msg.role === "user"
                            ? "bg-brand-600 text-white rounded-tr-sm"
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
                            prose-code:text-brand-700 prose-code:bg-brand-50 prose-code:px-1 prose-code:rounded prose-code:text-xs
                            prose-hr:my-2
                            [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                            <LazyMarkdown content={msg.content} />
                            {msg.isStreaming && (
                              <span className="inline-block w-[3px] h-[1em] bg-brand-500 ml-1 rounded-sm animate-pulse align-text-bottom" />
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {msg.thumbs && msg.thumbs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {msg.thumbs.map((src, n) => (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    key={n}
                                    src={src}
                                    alt={language === "zh" ? `已发送的图片 ${n + 1}` : `Sent image ${n + 1}`}
                                    className={cn(
                                      "rounded-xl object-cover",
                                      msg.thumbs!.length === 1 ? "max-w-full max-h-48" : "w-24 h-24"
                                    )}
                                  />
                                ))}
                              </div>
                            )}
                            {msg.content && (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {msg.role === "assistant" && msg.pointsUsed && !msg.isStreaming ? (
                      <p className="mt-1 text-[11px] text-gray-400">
                        {language === "zh" ? `消耗 ${msg.pointsUsed} 点` : `${msg.pointsUsed} points used`}
                      </p>
                    ) : null}

                    {canRetry && i === messages.length - 1 && (
                      <div className="mt-1.5 flex items-center gap-2">
                        {msg.status === "interrupted" && (
                          <span className="text-xs text-gray-500">
                            {language === "zh" ? "回复未完成" : "Reply is incomplete"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            if (await ensureCanChat()) requestReply(messages.slice(0, -1));
                          }}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs font-medium text-brand-700 border border-brand-200 bg-white hover:bg-brand-50 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          {language === "zh" ? "重试" : "Try again"}
                        </button>
                      </div>
                    )}

                    {/* Route suggestion card: usable as soon as the route arrives, before the summary ends */}
                    {msg.role === "assistant" &&
                      msg.routeSuggestion &&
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
                          "调整当前路线的顺序，少走回头路",
                          "给第 1 天加一家附近的本地餐厅",
                          "把路线扩成 3 天",
                        ]
                      : [
                          "Reorder my stops to cut backtracking",
                          "Add a local restaurant near day 1",
                          "Stretch this trip to 3 days",
                        ]
                    : language === "zh"
                    ? [
                        "成都 2 天，吃和逛，自驾",
                        "北京 3 天，看古迹，坐地铁",
                        "杭州周末，西湖边走走",
                      ]
                    : [
                        "2-day Chengdu food & culture trip (driving)",
                        "3-day Beijing classic history trip (transit)",
                        "Weekend Hangzhou West Lake walk (walking)",
                      ]
                  ).map((promptText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setInput(promptText);
                        textareaRef.current?.focus();
                      }}
                      className="inline-flex items-center text-left text-xs px-3 min-h-[36px] rounded-full bg-white hover:bg-brand-50 text-gray-700 hover:text-brand-700 border border-gray-200 transition-colors"
                    >
                      {promptText}
                    </button>
                  ))}
                  <p className="w-full text-[11px] text-gray-500 pt-0.5">
                    {language === "zh" ? "点一个填进输入框，改好再发送。" : "Tap one to fill the box, edit, then send."}
                    {quota &&
                      (quota.freeLeft > 0
                        ? language === "zh"
                          ? `每次发送用 1 次免费对话，今天还剩 ${quota.freeLeft} 次。`
                          : ` Each send uses one free chat; ${quota.freeLeft} left today.`
                        : language === "zh"
                        ? "今天的免费次数已用完，发送后按实际用量扣 AI 点数。"
                        : " Today's free chats are used; sending uses AI points by actual use.")}
                  </p>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="flex-shrink-0 p-3 border-t border-gray-100">
              {quota && (showQuotaPanel || !canChat(quota)) ? (
                <div className="mb-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2" role="status">
                  <p className="font-semibold">
                    {language === "zh"
                      ? `今日 ${quota.freeDaily} 次免费对话已用完 · AI 点数 ${quota.points}`
                      : `Today's ${quota.freeDaily} free chats are used · ${quota.points} AI points`}
                  </p>
                  <p>
                    {language === "zh"
                      ? `1 积分可兑换 ${quota.pointsPerCredit} AI 点数，每次对话按实际用量扣点。你有 ${quota.credits} 积分。`
                      : `1 credit = ${quota.pointsPerCredit} AI points, charged by actual use. You have ${quota.credits} credits.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {EXCHANGE_OPTIONS.map((credits) => (
                      <Button
                        key={credits}
                        size="sm"
                        disabled={exchanging !== null || quota.credits < credits}
                        onClick={() => setExchangeToConfirm(credits)}
                        className="h-8 rounded-lg bg-brand-600 hover:bg-brand-700 text-white border-0"
                      >
                        {exchanging === credits && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                        {language === "zh"
                          ? `${credits} 积分换 ${credits * quota.pointsPerCredit} 点`
                          : `${credits} credit${credits > 1 ? "s" : ""} → ${credits * quota.pointsPerCredit} pts`}
                      </Button>
                    ))}
                    <Link
                      href="/credits"
                      className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                    >
                      <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                      {language === "zh" ? "购买积分" : "Buy credits"}
                    </Link>
                  </div>
                </div>
              ) : quota ? (
                <p className="mb-1.5 text-[11px] text-gray-500">
                  {quota.freeLeft > 0
                    ? language === "zh"
                      ? `今日免费对话剩余 ${quota.freeLeft}/${quota.freeDaily} 次`
                      : `${quota.freeLeft}/${quota.freeDaily} free chats left today`
                    : language === "zh"
                    ? `今日免费次数已用完 · 按用量扣 AI 点数（剩余 ${quota.points}）`
                    : `Free chats used · paying with AI points (${quota.points} left)`}
                </p>
              ) : null}
              {(pendingImages.length > 0 || isReadingFiles) && (
                <div className="flex flex-wrap items-center gap-2.5 mb-2 pt-1.5">
                  {pendingImages.map((image, n) => (
                    <div key={n} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.thumb}
                        alt={language === "zh" ? `待发送的图片 ${n + 1}` : `Image to send ${n + 1}`}
                        className="h-16 w-16 rounded-xl object-cover border border-brand-200"
                      />
                      <button
                        type="button"
                        onClick={() => setPendingImages((prev) => prev.filter((_, k) => k !== n))}
                        aria-label={language === "zh" ? `移除图片 ${n + 1}` : `Remove image ${n + 1}`}
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-gray-700 text-white flex items-center justify-center hover:bg-gray-900 transition-colors"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {isReadingFiles && <Loader2 className="h-5 w-5 text-brand-600 animate-spin" />}
                </div>
              )}
              <div className="flex gap-2 items-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleImageSelect}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading || isReadingFiles || pendingImages.length >= MAX_CHAT_IMAGES}
                  title={language === "zh" ? "添加图片（也可以直接粘贴）" : "Add images (or paste them)"}
                  aria-label={language === "zh" ? "添加图片" : "Add images"}
                  className="h-11 w-11 rounded-xl flex items-center justify-center flex-shrink-0 border border-gray-200 text-gray-500 hover:border-brand-300 hover:text-brand-600 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  maxLength={MAX_INPUT_CHARS}
                  placeholder={
                    pendingImages.length > 0
                      ? language === "zh"
                        ? "补充说明，或直接发送"
                        : "Add details, or just send"
                      : t.aiPlannerPlaceholder
                  }
                  rows={2}
                  className="flex-1 resize-none text-sm rounded-xl border-gray-200 focus:border-brand-300 focus:ring-brand-200 min-h-[52px] max-h-[120px] transition-all duration-200"
                  disabled={isLoading}
                />
                {isLoading ? (
                  <Button
                    onClick={handleStopStream}
                    className="h-11 w-11 rounded-xl p-0 bg-red-500 hover:bg-red-600 text-white border-0 flex-shrink-0 active:scale-95 transition-all duration-200"
                    title={language === "zh" ? "停止生成" : "Stop generating"}
                    aria-label={language === "zh" ? "停止生成" : "Stop generating"}
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </Button>
                ) : (
                  <Button
                    onClick={() => sendMessage()}
                    disabled={isReadingFiles || (!input.trim() && pendingImages.length === 0)}
                    className="h-11 w-11 rounded-xl p-0 bg-brand-600 hover:bg-brand-700 text-white border-0 flex-shrink-0 active:scale-95 transition-all duration-200"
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
        <DialogContent className="sm:max-w-[400px] max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t.aiPlannerConfirmTitle}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-sm text-gray-600">
            {currentTracksCount > 0
              ? t.aiPlannerConfirmReplace
              : language === "zh"
              ? "这些天和地点会放进当前路线，之后都可以修改。"
              : "These days and places go into this route. You can edit everything afterwards."}
          </div>
          {pendingRoute && (
            <div className="rounded-lg bg-brand-50 p-3 text-sm space-y-1">
              {pendingRoute.days.map((day, i) => (
                <div key={i} className="flex items-center gap-2 text-brand-800">
                  <span className="font-medium">{day.dayText}</span>
                  <span className="text-brand-700 text-xs">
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
                className="flex-1 border-brand-300 text-brand-700 hover:bg-brand-50"
              >
                {language === "zh" ? "追加到末尾" : "Append days"}
              </Button>
            )}
            <Button
              onClick={() => handleConfirmApply("replace")}
              className="flex-1 bg-brand-600 hover:bg-brand-700 text-white border-0"
            >
              {currentTracksCount > 0
                ? language === "zh"
                  ? "替换当前路线"
                  : "Replace current"
                : t.aiPlannerConfirmBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm AI points exchange: spends credits, so the amount and the balance afterwards come first */}
      <Dialog open={exchangeToConfirm !== null} onOpenChange={(open) => !open && setExchangeToConfirm(null)}>
        <DialogContent className="sm:max-w-[400px] max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {language === "zh"
                ? `用 ${exchangeToConfirm ?? 0} 积分兑换 AI 点数？`
                : `Exchange ${exchangeToConfirm ?? 0} credit${(exchangeToConfirm ?? 0) > 1 ? "s" : ""} for AI points?`}
            </DialogTitle>
          </DialogHeader>
          {quota && exchangeToConfirm !== null && (
            <dl className="rounded-xl border border-gray-200 p-3 text-sm space-y-1.5">
              <div className="flex justify-between gap-3">
                <dt className="text-gray-600">{language === "zh" ? "扣除积分" : "Credits used"}</dt>
                <dd className="font-semibold tabular-nums text-gray-900">{exchangeToConfirm}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-600">{language === "zh" ? "兑换后剩余积分" : "Credits left"}</dt>
                <dd className="font-semibold tabular-nums text-gray-900">{quota.credits - exchangeToConfirm}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-600">{language === "zh" ? "AI 点数" : "AI points"}</dt>
                <dd className="font-semibold tabular-nums text-gray-900">
                  {quota.points} → {quota.points + exchangeToConfirm * quota.pointsPerCredit}
                </dd>
              </div>
            </dl>
          )}
          <p className="text-xs text-gray-500">
            {language === "zh"
              ? "AI 点数每次对话按实际用量扣除。"
              : "AI points are charged by actual use in each chat."}
          </p>
          <DialogFooter className="flex gap-2 sm:flex-row flex-col">
            <Button variant="outline" autoFocus onClick={() => setExchangeToConfirm(null)} className="flex-1">
              {t.cancel}
            </Button>
            <Button
              onClick={() => exchangeToConfirm !== null && handleExchange(exchangeToConfirm)}
              className="flex-1 bg-brand-600 hover:bg-brand-700 text-white border-0"
            >
              {language === "zh" ? "确认兑换" : "Exchange"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Clear Chat Dialog */}
      <Dialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
        <DialogContent className="sm:max-w-[400px] max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-red-500" />
              {language === "zh" ? "清空对话" : "Clear chat"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-sm text-gray-600">
            {language === "zh"
              ? "确定要清空这条路线的全部聊天记录吗？清空后无法恢复。"
              : "Clear all chat history for this route? This cannot be undone."}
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
              className="flex-1 bg-red-600 hover:bg-red-700 text-white border-0"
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
