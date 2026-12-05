import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";

export interface ConversationRecord {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface SourceLink {
  title: string;
  uri: string;
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  image_url: string | null;
  sources: SourceLink[] | null;
  mode: string | null;
  created_at: string;
}

export interface MemoryRecord {
  id: string;
  content: string;
  category: string;
  created_at: string;
}

let cachedClient: SupabaseClient | null = null;

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)
  );
}

export function getSupabaseClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    const err = new Error("Supabase environment variables are not configured.");
    (err as Error & { code?: string }).code = "SUPABASE_NOT_CONFIGURED";
    throw err;
  }
  if (!cachedClient) {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedClient;
}

export function getSchemaSql(): string {
  try {
    return fs.readFileSync(path.resolve(process.cwd(), "supabase_schema.sql"), "utf8");
  } catch {
    return "";
  }
}

export function classifySupabaseError(error: unknown): {
  status: number;
  code: string;
  message: string;
  schemaSql?: string;
} {
  const e = error as { code?: string; message?: string; details?: string };
  const msg = e?.message || "Supabase database error";
  if (
    e?.code === "SUPABASE_NOT_CONFIGURED" ||
    msg.includes("not configured")
  ) {
    return {
      status: 503,
      code: "SUPABASE_NOT_CONFIGURED",
      message: "Supabase URL or key is missing in environment variables.",
      schemaSql: getSchemaSql(),
    };
  }
  if (
    e?.code === "42P01" ||
    e?.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the table")
  ) {
    return {
      status: 503,
      code: "SUPABASE_TABLES_MISSING",
      message:
        "Required Supabase tables (conversations, messages, memories) were not found. Run supabase_schema.sql in your Supabase SQL Editor.",
      schemaSql: getSchemaSql(),
    };
  }
  return {
    status: 500,
    code: e?.code || "SUPABASE_ERROR",
    message: msg,
  };
}

export async function listConversations(): Promise<ConversationRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as ConversationRecord[];
}

export async function createConversation(title = "New Chat"): Promise<ConversationRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("conversations")
    .insert({ title })
    .select("*")
    .single();
  if (error) throw error;
  return data as ConversationRecord;
}

export async function updateConversation(
  id: string,
  fields: Partial<Pick<ConversationRecord, "title" | "updated_at">>
): Promise<ConversationRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("conversations")
    .update({ ...fields, updated_at: fields.updated_at ?? new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as ConversationRecord;
}

export async function deleteConversation(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("conversations").delete().eq("id", id);
  if (error) throw error;
}

export async function getMessages(conversationId: string): Promise<MessageRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as MessageRecord[];
}

export async function insertMessage(input: {
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  image_url?: string | null;
  sources?: SourceLink[] | null;
  mode?: string | null;
}): Promise<MessageRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversation_id,
      role: input.role,
      content: input.content,
      image_url: input.image_url ?? null,
      sources: input.sources ?? null,
      mode: input.mode ?? "chat",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as MessageRecord;
}

export async function listMemories(): Promise<MemoryRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("memories")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as MemoryRecord[];
}

export async function insertMemory(
  content: string,
  category = "general"
): Promise<MemoryRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("memories")
    .insert({ content, category })
    .select("*")
    .single();
  if (error) throw error;
  return data as MemoryRecord;
}

export async function deleteMemory(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("memories").delete().eq("id", id);
  if (error) throw error;
}
