export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface SourceLink {
  title: string;
  uri: string;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at: string;
}

export type MessageMode = "chat" | "image_gen" | "image_edit" | "vision" | "voice";

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  image_url?: string | null;
  sources?: SourceLink[] | null;
  mode?: MessageMode | string | null;
  created_at: string;
  savedMemories?: MemoryItem[];
  isStreaming?: boolean;
}

export type ComposerMode = "chat" | "image_gen" | "image_edit";

export interface HealthStatus {
  ok: boolean;
  gemini: boolean;
  supabase: boolean;
  supabaseErrorCode: string | null;
  cloudflare: boolean;
}

export type VoiceName = "Kore" | "Zephyr" | "Puck" | "Charon" | "Fenrir";
