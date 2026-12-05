import {
  Conversation,
  HealthStatus,
  MemoryItem,
  Message,
  SourceLink,
  VoiceName,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  code?: string;
  schemaSql?: string;
  status: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    schemaSql?: string
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.schemaSql = schemaSql;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.message || `Request failed (${res.status})`,
      res.status,
      data?.code,
      data?.schemaSql
    );
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(apiUrl("/api/health"));
  return parseJsonResponse<HealthStatus>(res);
}

export async function fetchConversations(): Promise<Conversation[]> {
  const res = await fetch(apiUrl("/api/conversations"));
  const data = await parseJsonResponse<{ conversations: Conversation[] }>(res);
  return data.conversations;
}

export async function createConversation(
  title = "New Chat"
): Promise<Conversation> {
  const res = await fetch(apiUrl("/api/conversations"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  const data = await parseJsonResponse<{ conversation: Conversation }>(res);
  return data.conversation;
}

export async function deleteConversation(id: string): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/conversations/${encodeURIComponent(id)}`),
    {
      method: "DELETE",
    }
  );
  await parseJsonResponse<{ deleted: boolean }>(res);
}

export async function fetchMessages(conversationId: string): Promise<Message[]> {
  const res = await fetch(
    apiUrl(`/api/conversations/${encodeURIComponent(conversationId)}/messages`)
  );
  const data = await parseJsonResponse<{ messages: Message[] }>(res);
  return data.messages;
}

export async function fetchMemories(): Promise<MemoryItem[]> {
  const res = await fetch(apiUrl("/api/memories"));
  const data = await parseJsonResponse<{ memories: MemoryItem[] }>(res);
  return data.memories;
}

export async function createMemory(
  content: string,
  category = "general"
): Promise<MemoryItem> {
  const res = await fetch(apiUrl("/api/memories"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, category }),
  });
  const data = await parseJsonResponse<{ memory: MemoryItem }>(res);
  return data.memory;
}

export async function deleteMemory(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/memories/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
  await parseJsonResponse<{ deleted: boolean }>(res);
}

export interface StreamChatParams {
  conversationId: string | null;
  message: string;
  image?: { data: string; mimeType: string } | null;
  useSearch: boolean;
  mode?: string;
  historyFallback?: Array<{ role: "user" | "assistant"; content: string }>;
  signal?: AbortSignal;
  onConversationCreated?: (conversation: Conversation) => void;
  onDelta: (text: string) => void;
  onSources?: (sources: SourceLink[]) => void;
  onMemoriesSaved?: (memories: MemoryItem[]) => void;
  onDone?: (payload: {
    messageId?: string;
    conversationId?: string | null;
    conversationTitle?: string;
  }) => void;
}

export async function streamChat(params: StreamChatParams): Promise<void> {
  const res = await fetch(apiUrl("/api/chat/stream"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      conversationId: params.conversationId,
      message: params.message,
      image: params.image ?? undefined,
      useSearch: params.useSearch,
      mode: params.mode ?? "chat",
      historyFallback: params.historyFallback ?? [],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(
      err?.message || `Chat request failed (${res.status})`,
      res.status
    );
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response is unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const rawEvent of events) {
      const line = rawEvent
        .split("\n")
        .find((l) => l.startsWith("data: "));
      if (!line) continue;
      const jsonStr = line.slice(6);
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (event.type === "conversation" && event.conversation) {
        params.onConversationCreated?.(event.conversation as Conversation);
      } else if (event.type === "delta" && typeof event.text === "string") {
        params.onDelta(event.text);
      } else if (event.type === "sources" && Array.isArray(event.sources)) {
        params.onSources?.(event.sources as SourceLink[]);
      } else if (event.type === "memory" && Array.isArray(event.memories)) {
        params.onMemoriesSaved?.(event.memories as MemoryItem[]);
      } else if (event.type === "error") {
        throw new Error(
          typeof event.message === "string"
            ? event.message
            : "Streaming error occurred."
        );
      } else if (event.type === "done") {
        params.onDone?.({
          messageId:
            typeof event.messageId === "string" ? event.messageId : undefined,
          conversationId:
            typeof event.conversationId === "string"
              ? event.conversationId
              : null,
          conversationTitle:
            typeof event.conversationTitle === "string"
              ? event.conversationTitle
              : undefined,
        });
      }
    }
  }
}

export async function generateImage(params: {
  conversationId: string | null;
  prompt: string;
  steps?: number;
}): Promise<{
  imageUrl: string;
  conversation?: Conversation | null;
  conversationId?: string | null;
  assistantMessage?: Message;
}> {
  const res = await fetch(apiUrl("/api/images/generate"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function editImage(params: {
  conversationId: string | null;
  imageBase64: string;
  mimeType: string;
  instruction: string;
  strength?: number;
}): Promise<{
  imageUrl: string;
  refinedPrompt?: string;
  conversation?: Conversation | null;
  conversationId?: string | null;
  assistantMessage?: Message;
}> {
  const res = await fetch(apiUrl("/api/images/edit"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const res = await fetch(apiUrl("/api/voice/transcribe"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await parseJsonResponse<{ text: string }>(res);
  return data.text;
}

export async function synthesizeSpeech(
  text: string,
  voiceName: VoiceName = "Kore"
): Promise<string> {
  const res = await fetch(apiUrl("/api/voice/tts"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voiceName }),
  });
  const data = await parseJsonResponse<{ audioBase64: string; mimeType: string }>(
    res
  );
  return `data:${data.mimeType};base64,${data.audioBase64}`;
}

export async function resizeImageForUpload(
  file: File,
  maxDimension = 1280
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const scale = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = "image/jpeg";
        const dataUrl = canvas.toDataURL(mimeType, 0.88);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ dataUrl, base64, mimeType });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
