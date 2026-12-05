import "dotenv/config";
import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { Type, Content, Part } from "@google/genai";
import { getGeminiClient, getTtsClient, hasGeminiKey } from "./server/gemini";
import {
  hasSupabaseConfig,
  classifySupabaseError,
  listConversations,
  createConversation,
  updateConversation,
  deleteConversation,
  getMessages,
  insertMessage,
  listMemories,
  insertMemory,
  deleteMemory,
  MemoryRecord,
  SourceLink,
} from "./server/supabase";
import {
  hasCloudflareConfig,
  generateCloudflareImage,
  editCloudflareImage,
} from "./server/cloudflare";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function buildSystemInstruction(memories: MemoryRecord[]): string {
  const base = [
    "You are BHASHA AI ('Chat • Learn • Create • Grow' — India's Complete AI Assistant).",
    "The user's name is Shubham. Greet and address Shubham naturally when appropriate.",
    "You are warm, articulate, accurate, and deeply fluent across Indian languages (Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Assamese) as well as global English.",
    "Always reply in the language or script the user writes in unless they ask you to translate or switch languages.",
    "Format responses clearly with Markdown, clean code blocks with language tags when sharing code, and concise bullet lists when helpful.",
    "When Google Search grounding is active and provides current facts, ground your answer accurately and cite key details clearly.",
  ];

  if (memories.length > 0) {
    base.push(
      "\nPersistent User Memories (remembered across sessions — use naturally without explicitly saying 'according to my database' unless asked):"
    );
    for (const mem of memories.slice(0, 40)) {
      base.push(`- [${mem.category}] ${mem.content}`);
    }
  }

  return base.join("\n");
}

async function extractAndSaveMemories(
  userText: string,
  assistantText: string,
  existingMemories: MemoryRecord[]
): Promise<MemoryRecord[]> {
  if (!hasGeminiKey() || !hasSupabaseConfig()) return [];
  if (userText.trim().length < 6) return [];

  try {
    const ai = getGeminiClient();
    const existingList = existingMemories.map((m) => m.content).join("\n- ");

    const prompt = [
      "Analyze the user's message and assistant response below to decide if the user shared any durable personal fact, preference, name, location, occupation, language preference, skill level, or ongoing goal worth remembering across future sessions.",
      "Do NOT extract transient questions, one-off tasks, or facts already present in Existing Memories.",
      "Return an empty array [] if there are no new durable facts or preferences.",
      `\nExisting Memories:\n${existingList ? `- ${existingList}` : "(none)"}`,
      `\nUser Message:\n${userText.slice(0, 2000)}`,
      `\nAssistant Reply:\n${assistantText.slice(0, 1000)}`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              content: {
                type: Type.STRING,
                description:
                  "A concise third-person or neutral statement of the user's fact or preference (e.g., 'Prefers explanations in Hinglish', 'Works as a frontend developer in Bengaluru').",
              },
              category: {
                type: Type.STRING,
                description:
                  "One of: profile, preference, language, goal, work, general",
              },
            },
            required: ["content", "category"],
          },
        },
      },
    });

    const raw = (response.text ?? "[]").trim();
    const parsed = JSON.parse(raw) as Array<{
      content?: string;
      category?: string;
    }>;
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const existingNormalized = new Set(
      existingMemories.map((m) => m.content.trim().toLowerCase())
    );
    const saved: MemoryRecord[] = [];
    for (const item of parsed.slice(0, 3)) {
      const text = typeof item.content === "string" ? item.content.trim() : "";
      if (!text || text.length > 240) continue;
      if (existingNormalized.has(text.toLowerCase())) continue;
      const category =
        typeof item.category === "string" && item.category.trim()
          ? item.category.trim().slice(0, 32)
          : "general";
      const record = await insertMemory(text, category);
      saved.push(record);
      existingNormalized.add(text.toLowerCase());
    }
    return saved;
  } catch {
    return [];
  }
}

function generateTitleFromText(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New Chat";
  return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  const ALLOWED_NATIVE_ORIGINS = new Set([
    "capacitor://localhost",
    "http://localhost",
    "https://localhost",
  ]);
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_NATIVE_ORIGINS.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Health & integration readiness (never exposes secrets)
  app.get("/api/health", async (_req: Request, res: Response) => {
    let supabaseReady = false;
    let supabaseErrorCode: string | null = null;
    if (hasSupabaseConfig()) {
      try {
        await listConversations();
        supabaseReady = true;
      } catch (err) {
        const info = classifySupabaseError(err);
        supabaseErrorCode = info.code;
      }
    } else {
      supabaseErrorCode = "SUPABASE_NOT_CONFIGURED";
    }

    res.json({
      ok: true,
      gemini: hasGeminiKey(),
      supabase: supabaseReady,
      supabaseErrorCode,
      cloudflare: hasCloudflareConfig(),
    });
  });

  // Conversations CRUD
  app.get("/api/conversations", async (_req: Request, res: Response) => {
    try {
      const conversations = await listConversations();
      res.json({ conversations });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  app.post("/api/conversations", async (req: Request, res: Response) => {
    try {
      const rawTitle = req.body?.title;
      const title =
        typeof rawTitle === "string" && rawTitle.trim()
          ? rawTitle.trim().slice(0, 120)
          : "New Chat";
      const conversation = await createConversation(title);
      res.status(201).json({ conversation });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  app.delete("/api/conversations/:id", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        res.status(400).json({ message: "Invalid conversation ID." });
        return;
      }
      await deleteConversation(id);
      res.json({ deleted: true });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  app.get(
    "/api/conversations/:id/messages",
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        if (!isValidUuid(id)) {
          res.status(400).json({ message: "Invalid conversation ID." });
          return;
        }
        const messages = await getMessages(id);
        res.json({ messages });
      } catch (err) {
        const info = classifySupabaseError(err);
        res.status(info.status).json(info);
      }
    }
  );

  // Persistent Memories CRUD
  app.get("/api/memories", async (_req: Request, res: Response) => {
    try {
      const memories = await listMemories();
      res.json({ memories });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  app.post("/api/memories", async (req: Request, res: Response) => {
    try {
      const content = req.body?.content;
      const category = req.body?.category;
      if (typeof content !== "string" || !content.trim()) {
        res.status(400).json({ message: "Memory content is required." });
        return;
      }
      const cleanCategory =
        typeof category === "string" && category.trim()
          ? category.trim().slice(0, 32)
          : "general";
      const memory = await insertMemory(content.trim().slice(0, 400), cleanCategory);
      res.status(201).json({ memory });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  app.delete("/api/memories/:id", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        res.status(400).json({ message: "Invalid memory ID." });
        return;
      }
      await deleteMemory(id);
      res.json({ deleted: true });
    } catch (err) {
      const info = classifySupabaseError(err);
      res.status(info.status).json(info);
    }
  });

  // Streaming Chat + Vision + Google Search Grounding + Auto Memory Extraction
  app.post("/api/chat/stream", async (req: Request, res: Response) => {
    const {
      conversationId,
      message,
      image,
      useSearch = true,
      historyFallback = [],
      mode = "chat",
    } = req.body ?? {};

    const userText = typeof message === "string" ? message.trim() : "";
    const hasImage =
      image &&
      typeof image.data === "string" &&
      image.data.length > 0 &&
      typeof image.mimeType === "string" &&
      image.mimeType.startsWith("image/");

    if (!userText && !hasImage) {
      res.status(400).json({ message: "Message text or image is required." });
      return;
    }

    if (!hasGeminiKey()) {
      res.status(503).json({
        message: "GEMINI_API_KEY is not configured. Add it in Settings > Secrets.",
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const ai = getGeminiClient();

      // Load memories & conversation history from Supabase when available
      let memories: MemoryRecord[] = [];
      let priorMessages: Array<{
        role: "user" | "assistant";
        content: string;
      }> = [];
      let activeConversationId: string | null = isValidUuid(conversationId)
        ? conversationId
        : null;
      let updatedTitle: string | undefined;

      if (hasSupabaseConfig()) {
        try {
          memories = await listMemories();
          if (!activeConversationId) {
            const created = await createConversation(
              generateTitleFromText(userText || "Image Analysis")
            );
            activeConversationId = created.id;
            updatedTitle = created.title;
            sendEvent({
              type: "conversation",
              conversation: created,
            });
          } else {
            const existingMsgs = await getMessages(activeConversationId);
            priorMessages = existingMsgs.slice(-16).map((m) => ({
              role: m.role,
              content: m.content,
            }));
            if (existingMsgs.length === 0) {
              const newTitle = generateTitleFromText(userText || "Image Analysis");
              await updateConversation(activeConversationId, { title: newTitle });
              updatedTitle = newTitle;
            }
          }

          const imageDataUrl = hasImage
            ? `data:${image.mimeType};base64,${image.data.replace(/^data:image\/[a-zA-Z+]+;base64,/, "")}`
            : null;

          await insertMessage({
            conversation_id: activeConversationId,
            role: "user",
            content: userText || "Analyze this image.",
            image_url: imageDataUrl,
            mode: hasImage ? "vision" : String(mode || "chat"),
          });
        } catch {
          // If Supabase tables aren't ready, fall back to client-supplied history for this turn
          if (Array.isArray(historyFallback)) {
            priorMessages = historyFallback
              .slice(-16)
              .filter(
                (m: unknown): m is { role: "user" | "assistant"; content: string } =>
                  Boolean(
                    m &&
                      typeof m === "object" &&
                      ("role" in m) &&
                      ("content" in m) &&
                      typeof (m as { content: unknown }).content === "string"
                  )
              );
          }
          activeConversationId = null;
        }
      } else if (Array.isArray(historyFallback)) {
        priorMessages = historyFallback
          .slice(-16)
          .filter(
            (m: unknown): m is { role: "user" | "assistant"; content: string } =>
              Boolean(
                m &&
                  typeof m === "object" &&
                  "role" in m &&
                  "content" in m &&
                  typeof (m as { content: unknown }).content === "string"
              )
          );
      }

      const contents: Content[] = priorMessages
        .filter((m) => m.content.trim().length > 0)
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));

      const currentParts: Part[] = [];
      if (hasImage) {
        const cleanBase64 = image.data.replace(/^data:image\/[a-zA-Z+]+;base64,/, "");
        currentParts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: cleanBase64,
          },
        });
      }
      currentParts.push({
        text: userText || "Please describe and analyze this image in detail.",
      });
      contents.push({ role: "user", parts: currentParts });

      const stream = await ai.models.generateContentStream({
        model: "gemini-4-hydrogen",
        contents,
        config: {
          systemInstruction: buildSystemInstruction(memories),
          tools: useSearch ? [{ googleSearch: {} }] : undefined,
        },
      });

      let fullText = "";
      const sourceMap = new Map<string, SourceLink>();

      for await (const chunk of stream) {
        const delta = chunk.text ?? "";
        if (delta) {
          fullText += delta;
          sendEvent({ type: "delta", text: delta });
        }

        const groundingChunks =
          chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const gChunk of groundingChunks) {
            const uri = gChunk?.web?.uri;
            const title = gChunk?.web?.title;
            if (typeof uri === "string" && uri.startsWith("http")) {
              sourceMap.set(uri, {
                uri,
                title: typeof title === "string" && title.trim() ? title : uri,
              });
            }
          }
        }
      }

      const sources = Array.from(sourceMap.values());
      if (sources.length > 0) {
        sendEvent({ type: "sources", sources });
      }

      let savedMessageId: string | undefined;
      if (activeConversationId && hasSupabaseConfig()) {
        try {
          const savedAssistant = await insertMessage({
            conversation_id: activeConversationId,
            role: "assistant",
            content: fullText,
            sources: sources.length > 0 ? sources : null,
            mode: hasImage ? "vision" : String(mode || "chat"),
          });
          savedMessageId = savedAssistant.id;
          await updateConversation(activeConversationId, {
            updated_at: new Date().toISOString(),
          });
        } catch {
          // Non-fatal if DB insert failed
        }
      }

      // Extract persistent memories automatically
      const newMemories = await extractAndSaveMemories(
        userText,
        fullText,
        memories
      );
      if (newMemories.length > 0) {
        sendEvent({ type: "memory", memories: newMemories });
      }

      sendEvent({
        type: "done",
        messageId: savedMessageId,
        conversationId: activeConversationId,
        conversationTitle: updatedTitle,
      });
      res.end();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to generate response.";
      sendEvent({ type: "error", message: msg });
      res.end();
    }
  });

  // Image Generation (Cloudflare Workers AI Flux)
  app.post("/api/images/generate", async (req: Request, res: Response) => {
    try {
      const { conversationId, prompt, steps = 4 } = req.body ?? {};
      if (typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ message: "Image prompt is required." });
        return;
      }
      if (!hasCloudflareConfig()) {
        res.status(503).json({
          message:
            "Cloudflare Workers AI credentials are not configured in environment variables.",
        });
        return;
      }

      const cleanPrompt = prompt.trim().slice(0, 1000);
      const imageUrl = await generateCloudflareImage(cleanPrompt, Number(steps) || 4);

      let activeConversationId: string | null = isValidUuid(conversationId)
        ? conversationId
        : null;
      let createdConversation = null;

      if (hasSupabaseConfig()) {
        try {
          if (!activeConversationId) {
            createdConversation = await createConversation(
              generateTitleFromText(`Image: ${cleanPrompt}`)
            );
            activeConversationId = createdConversation.id;
          } else {
            const msgs = await getMessages(activeConversationId);
            if (msgs.length === 0) {
              await updateConversation(activeConversationId, {
                title: generateTitleFromText(`Image: ${cleanPrompt}`),
              });
            }
          }

          await insertMessage({
            conversation_id: activeConversationId,
            role: "user",
            content: cleanPrompt,
            mode: "image_gen",
          });

          const assistantMsg = await insertMessage({
            conversation_id: activeConversationId,
            role: "assistant",
            content: `Generated image for: "${cleanPrompt}"`,
            image_url: imageUrl,
            mode: "image_gen",
          });

          await updateConversation(activeConversationId, {
            updated_at: new Date().toISOString(),
          });

          res.json({
            imageUrl,
            conversation: createdConversation,
            conversationId: activeConversationId,
            assistantMessage: assistantMsg,
          });
          return;
        } catch {
          // Fallback to returning generated image even if Supabase tables are missing
        }
      }

      res.json({
        imageUrl,
        conversationId: activeConversationId,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Image generation failed.";
      res.status(500).json({ message: msg });
    }
  });

  // Image Edit (Gemini Vision scene understanding + Cloudflare Workers AI img2img)
  app.post("/api/images/edit", async (req: Request, res: Response) => {
    try {
      const {
        conversationId,
        imageBase64,
        mimeType = "image/jpeg",
        instruction,
        strength = 0.65,
      } = req.body ?? {};

      if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
        res.status(400).json({ message: "Source image is required for editing." });
        return;
      }
      if (typeof instruction !== "string" || !instruction.trim()) {
        res.status(400).json({ message: "Edit instruction is required." });
        return;
      }
      if (!hasCloudflareConfig()) {
        res.status(503).json({
          message:
            "Cloudflare Workers AI credentials are not configured in environment variables.",
        });
        return;
      }

      const cleanBase64 = imageBase64.replace(
        /^data:image\/[a-zA-Z+]+;base64,/,
        ""
      );
      const cleanInstruction = instruction.trim().slice(0, 600);

      // Use Gemini Vision to describe the source image combined with the requested edit
      let refinedPrompt = cleanInstruction;
      if (hasGeminiKey()) {
        try {
          const ai = getGeminiClient();
          const visionResp = await ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType:
                      typeof mimeType === "string" && mimeType.startsWith("image/")
                        ? mimeType
                        : "image/jpeg",
                    data: cleanBase64,
                  },
                },
                {
                  text: `Describe this image's subject, composition, and lighting concisely, and integrate this exact edit instruction into a single detailed image generation prompt (under 75 words, no preamble): "${cleanInstruction}"`,
                },
              ],
            },
          });
          if (visionResp.text?.trim()) {
            refinedPrompt = visionResp.text.trim().slice(0, 500);
          }
        } catch {
          refinedPrompt = cleanInstruction;
        }
      }

      const editedImageUrl = await editCloudflareImage(
        cleanBase64,
        refinedPrompt,
        Number(strength) || 0.65
      );

      let activeConversationId: string | null = isValidUuid(conversationId)
        ? conversationId
        : null;
      let createdConversation = null;

      if (hasSupabaseConfig()) {
        try {
          if (!activeConversationId) {
            createdConversation = await createConversation(
              generateTitleFromText(`Edit: ${cleanInstruction}`)
            );
            activeConversationId = createdConversation.id;
          }
          const sourceDataUrl = `data:${mimeType};base64,${cleanBase64}`;
          await insertMessage({
            conversation_id: activeConversationId,
            role: "user",
            content: cleanInstruction,
            image_url: sourceDataUrl,
            mode: "image_edit",
          });
          const assistantMsg = await insertMessage({
            conversation_id: activeConversationId,
            role: "assistant",
            content: `Edited image (${cleanInstruction})`,
            image_url: editedImageUrl,
            mode: "image_edit",
          });
          await updateConversation(activeConversationId, {
            updated_at: new Date().toISOString(),
          });

          res.json({
            imageUrl: editedImageUrl,
            refinedPrompt,
            conversation: createdConversation,
            conversationId: activeConversationId,
            assistantMessage: assistantMsg,
          });
          return;
        } catch {
          // Continue without DB persistence
        }
      }

      res.json({
        imageUrl: editedImageUrl,
        refinedPrompt,
        conversationId: activeConversationId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Image editing failed.";
      res.status(500).json({ message: msg });
    }
  });

  // Voice Speech-to-Text (Gemini Transcribe)
  app.post("/api/voice/transcribe", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = "audio/webm" } = req.body ?? {};
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        res.status(400).json({ message: "Audio data is required." });
        return;
      }
      if (!hasGeminiKey()) {
        res.status(503).json({ message: "GEMINI_API_KEY is not configured." });
        return;
      }

      const cleanAudio = audioBase64.replace(/^data:audio\/[^;]+;base64,/, "");
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType:
                  typeof mimeType === "string" && mimeType.startsWith("audio/")
                    ? mimeType.split(";")[0]
                    : "audio/webm",
                data: cleanAudio,
              },
            },
            {
              text: "Transcribe this speech accurately in its original language (English, Hindi, Hinglish, or Indian regional language). Output only the transcribed text with no commentary.",
            },
          ],
        },
      });

      res.json({ text: (response.text ?? "").trim() });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Audio transcription failed.";
      res.status(500).json({ message: msg });
    }
  });

  // Voice Text-to-Speech (Gemini 3.8 Flash Lite TTS, v1beta -> WAV)
  app.post("/api/voice/tts", async (req: Request, res: Response) => {
    try {
      const { text, voiceName = "Kore" } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ message: "Text is required for speech synthesis." });
        return;
      }
      if (!hasGeminiKey()) {
        res.status(503).json({ message: "GEMINI_API_KEY is not configured." });
        return;
      }

      const allowedVoices = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
      const safeVoice = allowedVoices.has(String(voiceName))
        ? String(voiceName)
        : "Kore";

      // Strip Markdown formatting so speech sounds natural
      const spokenText = text
        .replace(/```[\s\S]*?```/g, " Code block omitted. ")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_~#>]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 2200);

      const ttsAi = getTtsClient();
      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style: "Warm, natural, articulate assistant",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ message: "No audio returned by speech model." });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Speech synthesis failed.";
      res.status(500).json({ message: msg });
    }
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`BHASHA AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
