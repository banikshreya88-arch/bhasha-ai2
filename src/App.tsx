import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Menu,
  AudioLines,
  ArrowUpRight,
  AlertCircle,
  X,
  Database,
  Sparkles,
  Globe,
  Code2,
  GraduationCap,
  Wand2,
  History,
  Bookmark,
} from "lucide-react";
import {
  ComposerMode,
  Conversation,
  MemoryItem,
  Message,
  VoiceName,
} from "./types";
import {
  ApiError,
  createConversation,
  createMemory,
  deleteConversation,
  deleteMemory,
  editImage,
  fetchConversations,
  fetchHealth,
  fetchMemories,
  fetchMessages,
  generateImage,
  streamChat,
} from "./lib/api";
import { Sidebar } from "./components/Sidebar";
import { MessageItem } from "./components/MessageItem";
import { Composer } from "./components/Composer";
import { VoiceModeModal } from "./components/VoiceModeModal";
import { SchemaModal } from "./components/SchemaModal";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";

const STARTER_ACTIONS: Array<{
  title: string;
  subtitle: string;
  prompt?: string;
  action: "chat" | "image_gen" | "voice" | "image_edit";
  icon: "chat" | "image" | "voice" | "code" | "study" | "edit";
}> = [
  {
    title: "Chat & Search",
    subtitle: "Live web answers",
    prompt:
      "What are the major recent developments in India's AI and digital infrastructure this year?",
    action: "chat",
    icon: "chat",
  },
  {
    title: "Image Gen",
    subtitle: "Create AI artwork",
    prompt:
      "Golden hour monsoon evening in Varanasi ghats with warm brass diyas reflecting on calm river water, editorial photography",
    action: "image_gen",
    icon: "image",
  },
  {
    title: "Voice AI",
    subtitle: "Talk naturally",
    action: "voice",
    icon: "voice",
  },
  {
    title: "Code",
    subtitle: "Build & debug",
    prompt:
      "Write a clean TypeScript sliding-window rate limiter middleware for Express with clear inline comments.",
    action: "chat",
    icon: "code",
  },
  {
    title: "Study",
    subtitle: "Learn in Hinglish",
    prompt:
      "Explain how UPI settles real-time bank transfers in simple Hinglish with an everyday analogy.",
    action: "chat",
    icon: "study",
  },
  {
    title: "Image Edit",
    subtitle: "Modify any photo",
    action: "image_edit",
    icon: "edit",
  },
];

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = window.localStorage.getItem("bhasha_theme");
    if (saved) return saved === "dark";
    return true;
  });
  const [sidebarTab, setSidebarTab] = useState<"chats" | "memories">("chats");

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);

  const [composerMode, setComposerMode] = useState<ComposerMode>("chat");
  const [useSearch, setUseSearch] = useState(true);
  const [voiceName, setVoiceName] = useState<VoiceName>("Kore");

  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const [editSourceImage, setEditSourceImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);

  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isSchemaModalOpen, setIsSchemaModalOpen] = useState(false);
  const [supabaseMissingTables, setSupabaseMissingTables] = useState(false);
  const [missingServices, setMissingServices] = useState<string[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
      window.localStorage.setItem("bhasha_theme", "dark");
    } else {
      root.classList.remove("dark");
      window.localStorage.setItem("bhasha_theme", "light");
    }
  }, [isDark]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load initial health, conversations, and persistent memories
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const health = await fetchHealth();
        if (!mounted) return;
        const missing: string[] = [];
        if (!health.gemini) missing.push("Gemini AI");
        if (health.supabaseErrorCode === "SUPABASE_NOT_CONFIGURED") {
          missing.push("Supabase");
        }
        if (!health.cloudflare) missing.push("Cloudflare Image AI");
        setMissingServices(missing);

        if (health.supabaseErrorCode === "SUPABASE_TABLES_MISSING") {
          setSupabaseMissingTables(true);
        }

        if (health.supabase) {
          const [convs, mems] = await Promise.all([
            fetchConversations(),
            fetchMemories(),
          ]);
          if (!mounted) return;
          setConversations(convs);
          setMemories(mems);
        }
      } catch (err) {
        if (!mounted) return;
        if (
          err instanceof ApiError &&
          err.code === "SUPABASE_TABLES_MISSING"
        ) {
          setSupabaseMissingTables(true);
        }
      } finally {
        if (mounted) setIsLoadingInitial(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectConversation = useCallback(async (id: string) => {
    setActiveConversationId(id);
    setErrorBanner(null);
    setIsLoadingMessages(true);
    try {
      const msgs = await fetchMessages(id);
      setMessages(msgs);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not load conversation."
      );
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setActiveConversationId(null);
    setMessages([]);
    setErrorBanner(null);
    setComposerMode("chat");
  }, []);

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConversationId === id) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to delete conversation."
        );
      }
    },
    [activeConversationId]
  );

  const handleAddMemory = useCallback(
    async (content: string, category: string) => {
      try {
        const mem = await createMemory(content, category);
        setMemories((prev) => [mem, ...prev]);
      } catch (err) {
        if (
          err instanceof ApiError &&
          err.code === "SUPABASE_TABLES_MISSING"
        ) {
          setSupabaseMissingTables(true);
          setIsSchemaModalOpen(true);
        }
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to save memory."
        );
      }
    },
    []
  );

  const handleDeleteMemory = useCallback(async (id: string) => {
    try {
      await deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to delete memory."
      );
    }
  }, []);

  const handleStopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setIsBusy(false);
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
    );
  }, []);

  const runChatStream = useCallback(
    async (payload: {
      text: string;
      image: { dataUrl: string; base64: string; mimeType: string } | null;
      mode?: string;
    }): Promise<string> => {
      setErrorBanner(null);
      setIsBusy(true);
      setIsStreaming(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const userTempId = `user-${Date.now()}`;
      const assistantTempId = `assistant-${Date.now()}`;
      const nowIso = new Date().toISOString();

      const historySnapshot = messages
        .filter((m) => !m.isStreaming && m.content.trim().length > 0)
        .map((m) => ({ role: m.role, content: m.content }));

      const userMsg: Message = {
        id: userTempId,
        conversation_id: activeConversationId || "local",
        role: "user",
        content: payload.text || "Analyze this image.",
        image_url: payload.image?.dataUrl ?? null,
        mode: payload.image ? "vision" : payload.mode ?? "chat",
        created_at: nowIso,
      };

      const assistantMsg: Message = {
        id: assistantTempId,
        conversation_id: activeConversationId || "local",
        role: "assistant",
        content: "",
        mode: payload.image ? "vision" : payload.mode ?? "chat",
        created_at: nowIso,
        isStreaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);

      let fullReply = "";
      let resolvedConversationId = activeConversationId;

      try {
        await streamChat({
          conversationId: activeConversationId,
          message: payload.text,
          image: payload.image
            ? { data: payload.image.base64, mimeType: payload.image.mimeType }
            : null,
          useSearch,
          mode: payload.mode ?? "chat",
          historyFallback: historySnapshot,
          signal: controller.signal,
          onConversationCreated: (conv) => {
            resolvedConversationId = conv.id;
            setActiveConversationId(conv.id);
            setConversations((prev) => [
              conv,
              ...prev.filter((c) => c.id !== conv.id),
            ]);
          },
          onDelta: (delta) => {
            fullReply += delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? { ...m, content: m.content + delta }
                  : m
              )
            );
          },
          onSources: (sources) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId ? { ...m, sources } : m
              )
            );
          },
          onMemoriesSaved: (newMems) => {
            setMemories((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const fresh = newMems.filter((n) => !existingIds.has(n.id));
              return [...fresh, ...prev];
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId ? { ...m, savedMemories: newMems } : m
              )
            );
          },
          onDone: (donePayload) => {
            if (donePayload.conversationId && !resolvedConversationId) {
              setActiveConversationId(donePayload.conversationId);
            }
            if (donePayload.conversationTitle && resolvedConversationId) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === resolvedConversationId
                    ? {
                        ...c,
                        title: donePayload.conversationTitle!,
                        updated_at: new Date().toISOString(),
                      }
                    : c
                )
              );
            } else if (resolvedConversationId) {
              setConversations((prev) => {
                const target = prev.find((c) => c.id === resolvedConversationId);
                if (!target) return prev;
                const updated = {
                  ...target,
                  updated_at: new Date().toISOString(),
                };
                return [
                  updated,
                  ...prev.filter((c) => c.id !== resolvedConversationId),
                ];
              });
            }

            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTempId
                  ? {
                      ...m,
                      id: donePayload.messageId || m.id,
                      isStreaming: false,
                    }
                  : m
              )
            );
          },
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          const errText =
            err instanceof Error
              ? err.message
              : "Failed to receive response from BHASHA AI.";
          setErrorBanner(errText);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantTempId
                ? {
                    ...m,
                    content:
                      m.content ||
                      `Unable to complete response: ${errText}`,
                    isStreaming: false,
                  }
                : m
            )
          );
        }
      } finally {
        setIsStreaming(false);
        setIsBusy(false);
        abortControllerRef.current = null;
      }

      return fullReply;
    },
    [activeConversationId, messages, useSearch]
  );

  const handleGenerateImage = useCallback(
    async (prompt: string, steps: number) => {
      setErrorBanner(null);
      setIsBusy(true);

      const nowIso = new Date().toISOString();
      const userMsgId = `user-img-${Date.now()}`;
      const assistantMsgId = `assistant-img-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          conversation_id: activeConversationId || "local",
          role: "user",
          content: prompt,
          mode: "image_gen",
          created_at: nowIso,
        },
        {
          id: assistantMsgId,
          conversation_id: activeConversationId || "local",
          role: "assistant",
          content: "Generating image...",
          mode: "image_gen",
          created_at: nowIso,
          isStreaming: true,
        },
      ]);

      try {
        const result = await generateImage({
          conversationId: activeConversationId,
          prompt,
          steps,
        });

        if (result.conversation) {
          setActiveConversationId(result.conversation.id);
          setConversations((prev) => [
            result.conversation!,
            ...prev.filter((c) => c.id !== result.conversation!.id),
          ]);
        } else if (result.conversationId && !activeConversationId) {
          setActiveConversationId(result.conversationId);
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  id: result.assistantMessage?.id || m.id,
                  content: `Generated image for: "${prompt}"`,
                  image_url: result.imageUrl,
                  isStreaming: false,
                }
              : m
          )
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Image generation failed.";
        setErrorBanner(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: `Image generation failed: ${msg}`,
                  isStreaming: false,
                }
              : m
          )
        );
      } finally {
        setIsBusy(false);
      }
    },
    [activeConversationId]
  );

  const handleEditImage = useCallback(
    async (payload: {
      imageDataUrl: string;
      imageBase64: string;
      mimeType: string;
      instruction: string;
      strength: number;
    }) => {
      setErrorBanner(null);
      setIsBusy(true);

      const nowIso = new Date().toISOString();
      const userMsgId = `user-edit-${Date.now()}`;
      const assistantMsgId = `assistant-edit-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          conversation_id: activeConversationId || "local",
          role: "user",
          content: payload.instruction,
          image_url: payload.imageDataUrl,
          mode: "image_edit",
          created_at: nowIso,
        },
        {
          id: assistantMsgId,
          conversation_id: activeConversationId || "local",
          role: "assistant",
          content: "Editing image...",
          mode: "image_edit",
          created_at: nowIso,
          isStreaming: true,
        },
      ]);

      try {
        const result = await editImage({
          conversationId: activeConversationId,
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          instruction: payload.instruction,
          strength: payload.strength,
        });

        if (result.conversation) {
          setActiveConversationId(result.conversation.id);
          setConversations((prev) => [
            result.conversation!,
            ...prev.filter((c) => c.id !== result.conversation!.id),
          ]);
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  id: result.assistantMessage?.id || m.id,
                  content: `Edited image (${payload.instruction})`,
                  image_url: result.imageUrl,
                  isStreaming: false,
                }
              : m
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Image edit failed.";
        setErrorBanner(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: `Image edit failed: ${msg}`,
                  isStreaming: false,
                }
              : m
          )
        );
      } finally {
        setIsBusy(false);
      }
    },
    [activeConversationId]
  );

  const handleUseImageForEdit = useCallback((imageUrl: string) => {
    const match = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/.exec(imageUrl);
    if (match) {
      setEditSourceImage({
        dataUrl: imageUrl,
        mimeType: match[1],
        base64: match[2],
      });
      setComposerMode("image_edit");
    } else {
      setErrorBanner("Only embedded/uploaded images can be loaded directly into the editor.");
    }
  }, []);

  const handleStarterClick = async (starter: (typeof STARTER_ACTIONS)[number]) => {
    if (starter.action === "voice") {
      setIsVoiceModalOpen(true);
      return;
    }
    if (starter.action === "image_edit") {
      setComposerMode("image_edit");
      return;
    }
    if (starter.action === "image_gen" && starter.prompt) {
      setComposerMode("image_gen");
      await handleGenerateImage(starter.prompt, 4);
      return;
    }
    if (starter.prompt) {
      setComposerMode("chat");
      await runChatStream({ text: starter.prompt, image: null });
    }
  };

  const activeTitle =
    conversations.find((c) => c.id === activeConversationId)?.title ||
    "New Conversation";

  const ensureConversationForVoice = async (transcript: string) => {
    if (!activeConversationId && !supabaseMissingTables) {
      try {
        const conv = await createConversation(
          transcript.slice(0, 45) || "Voice Chat"
        );
        setActiveConversationId(conv.id);
        setConversations((prev) => [conv, ...prev]);
      } catch {
        // Proceed with local stream if DB unavailable
      }
    }
    return runChatStream({
      text: transcript,
      image: null,
      mode: "voice",
    });
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-slate-900 dark:bg-[#060B18] dark:text-slate-100">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        memories={memories}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        supabaseMissingTables={supabaseMissingTables}
        onOpenSchemaModal={() => setIsSchemaModalOpen(true)}
        isLoadingInitial={isLoadingInitial}
        requestedTab={sidebarTab}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Workspace Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-[#060B18] sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSidebarTab("chats");
                setSidebarOpen(true);
              }}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
              aria-label="Open chat history and memories"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
                {activeTitle}
              </h1>
              {memories.length > 0 && (
                <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {memories.length}{" "}
                  {memories.length === 1 ? "memory" : "memories"} active across sessions
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => setIsVoiceModalOpen(true)}
              className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#C2410C]/50 hover:bg-orange-50 hover:text-[#C2410C] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-orange-500/40 dark:hover:bg-orange-950/30 dark:hover:text-orange-300 whitespace-nowrap shrink-0"
            >
              <AudioLines className="h-4 w-4 text-[#C2410C] dark:text-orange-400" />
              <span className="hidden sm:inline">Voice Mode</span>
              <span className="sm:hidden">Voice</span>
            </button>
          </div>
        </header>

        <OfflineIndicator />

        {/* Optional Setup / Error Notice */}
        {missingServices.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 sm:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="truncate">
                Environment variables pending for {missingServices.join(", ")}. Configure them in your cloud hosting Secrets panel.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMissingServices([])}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/40"
              aria-label="Dismiss configuration notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {supabaseMissingTables && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 sm:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <Database className="h-4 w-4 shrink-0" />
              <span className="truncate">
                Supabase tables (`conversations`, `messages`, `memories`) need to be created once to persist history.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsSchemaModalOpen(true)}
              className="shrink-0 rounded-md bg-amber-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800 dark:bg-amber-400 dark:text-slate-950 whitespace-nowrap"
            >
              View SQL
            </button>
          </div>
        )}

        {errorBanner && (
          <div className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200 sm:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="truncate">{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/40"
              aria-label="Dismiss alert"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Message Viewport */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          {isLoadingMessages ? (
            <div className="mx-auto max-w-3xl space-y-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-4 w-1/3 rounded bg-slate-200 animate-pulse dark:bg-slate-800" />
                  <div className="h-16 w-full rounded-xl bg-slate-100 animate-pulse dark:bg-slate-900" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center py-4 sm:py-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold tracking-wide text-[#C2410C] dark:text-orange-400">
                    BHASHA AI · India&apos;s Complete AI Assistant
                  </p>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl [text-wrap:balance]">
                    Hello, Shubham! How can I help you today?
                  </h2>
                  <p className="max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Chat with live Google Search, analyze photos, create or edit images, and talk naturally in Voice Mode.
                  </p>
                </div>

                <div className="shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-[#050B18] shadow-sm dark:border-slate-800">
                  <img
                    src="/assets/aistudio/image_032cbab4.png"
                    alt="BHASHA AI — Chat, Learn, Create, Grow"
                    className="h-28 w-auto object-contain sm:h-32"
                  />
                </div>
              </div>

              <div className="mt-5">
                <PWAInstallButton variant="banner" />
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                {STARTER_ACTIONS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => handleStarterClick(item)}
                    disabled={isBusy}
                    className="group flex min-h-[84px] flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 text-left transition-colors hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-[#0F172A]/80 dark:hover:border-slate-700 dark:hover:bg-slate-900"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                        {item.icon === "chat" && (
                          <Globe className="h-4 w-4 text-[#C2410C] dark:text-orange-400" />
                        )}
                        {item.icon === "image" && (
                          <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {item.icon === "voice" && (
                          <AudioLines className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        )}
                        {item.icon === "code" && (
                          <Code2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        )}
                        {item.icon === "study" && (
                          <GraduationCap className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                        )}
                        {item.icon === "edit" && (
                          <Wand2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                        )}
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-700 dark:group-hover:text-slate-200" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800/80">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Quick Access
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab("chats");
                    setSidebarOpen(true);
                  }}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5 text-slate-400" />
                  <span>Chat History</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab("memories");
                    setSidebarOpen(true);
                  }}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Bookmark className="h-3.5 w-3.5 text-[#C2410C] dark:text-orange-400" />
                  <span>Saved Memories ({memories.length})</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 pb-4">
              {messages.map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  voiceName={voiceName}
                  onUseImageForEdit={handleUseImageForEdit}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Multimodal Composer */}
        <Composer
          mode={composerMode}
          onModeChange={setComposerMode}
          useSearch={useSearch}
          onToggleSearch={() => setUseSearch((s) => !s)}
          isBusy={isBusy}
          isStreaming={isStreaming}
          onStopStreaming={handleStopStreaming}
          onSendChat={async (payload) => {
            await runChatStream(payload);
          }}
          onGenerateImage={handleGenerateImage}
          onEditImage={handleEditImage}
          editSourceImage={editSourceImage}
          onSetEditSourceImage={setEditSourceImage}
          onOpenVoiceMode={() => setIsVoiceModalOpen(true)}
          onNotifyError={(msg) => setErrorBanner(msg)}
        />
      </main>

      <VoiceModeModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        voiceName={voiceName}
        onVoiceChange={setVoiceName}
        onExecuteVoiceTurn={ensureConversationForVoice}
      />

      <SchemaModal
        isOpen={isSchemaModalOpen}
        onClose={() => setIsSchemaModalOpen(false)}
      />
    </div>
  );
}
