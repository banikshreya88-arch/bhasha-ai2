import React, { useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Volume2,
  Square,
  Wand2,
  Loader2,
  BookmarkCheck,
} from "lucide-react";
import { Message, VoiceName } from "../types";
import { MarkdownMessage } from "./MarkdownMessage";
import { synthesizeSpeech } from "../lib/api";

interface MessageItemProps {
  message: Message;
  voiceName: VoiceName;
  onUseImageForEdit: (imageUrl: string) => void;
}

function isSafeUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  voiceName,
  onUseImageForEdit,
}) => {
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isUser = message.role === "user";

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleSpeech = async () => {
    if (isSpeaking && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsSpeaking(false);
      return;
    }

    if (!message.content.trim() || isLoadingAudio) return;
    setIsLoadingAudio(true);
    try {
      const dataUrl = await synthesizeSpeech(message.content, voiceName);
      const audio = new Audio(dataUrl);
      audioRef.current = audio;
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      await audio.play();
    } catch {
      setIsSpeaking(false);
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const handleDownloadImage = () => {
    if (!message.image_url) return;
    const link = document.createElement("a");
    link.href = message.image_url;
    link.download = `bhasha-ai-${Date.now()}.png`;
    link.click();
  };

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] space-y-2.5 sm:max-w-[75%]">
          {message.image_url && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
              <img
                src={message.image_url}
                alt="Uploaded visual reference"
                referrerPolicy="no-referrer"
                className="max-h-72 w-auto object-contain"
              />
            </div>
          )}
          {message.content && (
            <div className="rounded-2xl rounded-tr-sm bg-slate-900 px-4 py-3 text-[15px] leading-relaxed text-white dark:bg-slate-100 dark:text-slate-900">
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <article className="group flex items-start gap-3 sm:gap-4">
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 font-display text-xs font-bold text-[#C2410C] dark:border-slate-800 dark:bg-slate-900 dark:text-orange-400"
        aria-hidden="true"
      >
        भ
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        {message.image_url && (
          <div className="inline-block overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
            <img
              src={message.image_url}
              alt={message.content || "Generated visual"}
              referrerPolicy="no-referrer"
              className="max-h-[420px] w-auto object-contain"
            />
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {message.mode === "image_edit" ? "Edited image" : "Generated image"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUseImageForEdit(message.image_url!)}
                  className="flex min-h-[32px] items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Edit image</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadImage}
                  className="flex min-h-[32px] items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {message.content ? (
          <MarkdownMessage content={message.content} />
        ) : message.isStreaming ? (
          <div className="flex items-center gap-2 py-1 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#C2410C]" />
            <span>Thinking...</span>
          </div>
        ) : null}

        {/* Grounding Sources */}
        {message.sources && message.sources.length > 0 && (
          <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <p className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Sources
            </p>
            <div className="flex flex-wrap gap-2">
              {message.sources
                .filter((src) => isSafeUrl(src.uri))
                .slice(0, 6)
                .map((src, idx) => (
                  <a
                    key={`${src.uri}-${idx}`}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-[260px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                  </a>
                ))}
            </div>
          </div>
        )}

        {/* Saved Memory Notice */}
        {message.savedMemories && message.savedMemories.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
            <BookmarkCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2410C] dark:text-orange-400" />
            <span>
              Saved to memory:{" "}
              {message.savedMemories.map((m) => `"${m.content}"`).join(" · ")}
            </span>
          </div>
        )}

        {/* Action Toolbar */}
        {!message.isStreaming && message.content && (
          <div className="flex items-center gap-3 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap"
              aria-label="Copy response"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Copied
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={isLoadingAudio}
              className="flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap"
              aria-label={isSpeaking ? "Stop reading aloud" : "Listen to response"}
            >
              {isLoadingAudio ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Preparing audio</span>
                </>
              ) : isSpeaking ? (
                <>
                  <Square className="h-3.5 w-3.5 text-[#C2410C]" />
                  <span className="text-[#C2410C]">Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Listen</span>
                </>
              )}
            </button>

            <span className="tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
              {formatTime(message.created_at)}
            </span>
          </div>
        )}
      </div>
    </article>
  );
};
