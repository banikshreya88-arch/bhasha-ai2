import React, { useRef, useState } from "react";
import {
  Send,
  Square,
  ImagePlus,
  Camera,
  Mic,
  Globe,
  Sparkles,
  Wand2,
  X,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { ComposerMode } from "../types";
import { resizeImageForUpload, transcribeAudio } from "../lib/api";

interface ComposerProps {
  mode: ComposerMode;
  onModeChange: (mode: ComposerMode) => void;
  useSearch: boolean;
  onToggleSearch: () => void;
  isBusy: boolean;
  isStreaming: boolean;
  onStopStreaming: () => void;
  onSendChat: (payload: {
    text: string;
    image: { dataUrl: string; base64: string; mimeType: string } | null;
  }) => Promise<void>;
  onGenerateImage: (prompt: string, steps: number) => Promise<void>;
  onEditImage: (payload: {
    imageDataUrl: string;
    imageBase64: string;
    mimeType: string;
    instruction: string;
    strength: number;
  }) => Promise<void>;
  editSourceImage: {
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null;
  onSetEditSourceImage: (
    img: { dataUrl: string; base64: string; mimeType: string } | null
  ) => void;
  onOpenVoiceMode: () => void;
  onNotifyError: (msg: string) => void;
}

export const Composer: React.FC<ComposerProps> = ({
  mode,
  onModeChange,
  useSearch,
  onToggleSearch,
  isBusy,
  isStreaming,
  onStopStreaming,
  onSendChat,
  onGenerateImage,
  onEditImage,
  editSourceImage,
  onSetEditSourceImage,
  onOpenVoiceMode,
  onNotifyError,
}) => {
  const [text, setText] = useState("");
  const [chatImage, setChatImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [imageSteps, setImageSteps] = useState(4);
  const [editStrength, setEditStrength] = useState(0.65);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelected = async (
    file: File | undefined,
    target: "chat" | "edit"
  ) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onNotifyError("Please select a valid image file (PNG, JPG, WebP).");
      return;
    }
    try {
      const resized = await resizeImageForUpload(file, 1280);
      if (target === "chat") {
        setChatImage(resized);
      } else {
        onSetEditSourceImage(resized);
      }
    } catch (err) {
      onNotifyError(
        err instanceof Error ? err.message : "Could not process image."
      );
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await handleFileSelected(file, mode === "image_edit" ? "edit" : "chat");
          break;
        }
      }
    }
  };

  const toggleDictation = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 200) return;

        setIsTranscribing(true);
        try {
          const reader = new FileReader();
          const base64 = await new Promise<string>((resolve, reject) => {
            reader.onerror = () => reject(new Error("Audio read failed."));
            reader.onload = () => {
              const result = String(reader.result || "");
              resolve(result.split(",")[1] || "");
            };
            reader.readAsDataURL(blob);
          });
          const transcript = await transcribeAudio(base64, mimeType);
          if (transcript) {
            setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        } catch (err) {
          onNotifyError(
            err instanceof Error ? err.message : "Voice transcription failed."
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      onNotifyError("Microphone access denied or unavailable in this browser.");
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isBusy) return;

    if (mode === "chat") {
      if (!text.trim() && !chatImage) return;
      const currentText = text;
      const currentImg = chatImage;
      setText("");
      setChatImage(null);
      await onSendChat({ text: currentText, image: currentImg });
      return;
    }

    if (mode === "image_gen") {
      if (!text.trim()) return;
      const prompt = text.trim();
      setText("");
      await onGenerateImage(prompt, imageSteps);
      return;
    }

    if (mode === "image_edit") {
      if (!editSourceImage) {
        onNotifyError("Upload or select an image to edit first.");
        return;
      }
      if (!text.trim()) {
        onNotifyError("Describe the edit you want to apply to the image.");
        return;
      }
      const instruction = text.trim();
      const sourceImg = editSourceImage;
      setText("");
      onSetEditSourceImage(null);
      await onEditImage({
        imageDataUrl: sourceImg.dataUrl,
        imageBase64: sourceImg.base64,
        mimeType: sourceImg.mimeType,
        instruction,
        strength: editStrength,
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const placeholderText =
    mode === "chat"
      ? chatImage
        ? "Ask a question about this image..."
        : "Ask BHASHA AI in any Indian or global language..."
      : mode === "image_gen"
      ? "Describe the image to generate (e.g., Monsoon evening in Varanasi, warm lantern glow)..."
      : "Describe what to change in the image (e.g., turn sky into golden sunset)...";

  return (
    <div className="border-t border-slate-200 bg-white/95 px-3 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-[#0B0F17]/95 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-2.5">
        {/* Mode Switcher & Search Toggle Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
            role="tablist"
            aria-label="Assistant mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "chat"}
              onClick={() => onModeChange("chat")}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === "chat"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat &amp; Vision</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "image_gen"}
              onClick={() => onModeChange("image_gen")}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === "image_gen"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Create Image</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "image_edit"}
              onClick={() => onModeChange("image_edit")}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === "image_edit"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Edit Image</span>
            </button>
          </div>

          {mode === "chat" && (
            <button
              type="button"
              onClick={onToggleSearch}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                useSearch
                  ? "border-[#C2410C]/40 bg-orange-50 text-[#C2410C] dark:border-orange-500/40 dark:bg-orange-950/30 dark:text-orange-300"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
              }`}
              aria-pressed={useSearch}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Web Search: {useSearch ? "On" : "Off"}</span>
            </button>
          )}

          {mode === "image_gen" && (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>Detail</span>
              <select
                value={imageSteps}
                onChange={(e) => setImageSteps(Number(e.target.value))}
                aria-label="Generation steps"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value={4}>Fast (4 steps)</option>
                <option value={6}>Balanced (6 steps)</option>
                <option value={8}>High (8 steps)</option>
              </select>
            </div>
          )}

          {mode === "image_edit" && (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>Strength</span>
              <select
                value={editStrength}
                onChange={(e) => setEditStrength(Number(e.target.value))}
                aria-label="Edit strength"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value={0.45}>Subtle</option>
                <option value={0.65}>Balanced</option>
                <option value={0.85}>Strong</option>
              </select>
            </div>
          )}
        </div>

        {/* Composer Surface */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 focus-within:border-slate-400 dark:border-slate-800 dark:bg-slate-900/90 dark:focus-within:border-slate-600"
        >
          {/* Chat Vision Image Preview */}
          {mode === "chat" && chatImage && (
            <div className="mb-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
              <img
                src={chatImage.dataUrl}
                alt="Attached for analysis"
                className="h-14 w-14 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Image attached for Vision analysis
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ask any question about this image below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatImage(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Remove attached image"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Edit Image Source Picker / Preview */}
          {mode === "image_edit" && (
            <div className="mb-2">
              {editSourceImage ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
                  <img
                    src={editSourceImage.dataUrl}
                    alt="Source image to edit"
                    className="h-14 w-14 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Source image ready to edit
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Enter your edit instructions below.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => editFileInputRef.current?.click()}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetEditSourceImage(null)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                    aria-label="Remove source image"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => editFileInputRef.current?.click()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-[#C2410C] hover:text-[#C2410C] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>Upload an existing image to edit</span>
                </button>
              )}
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={chatFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0], "chat");
              e.target.value = "";
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0], "chat");
              e.target.value = "";
            }}
          />
          <input
            ref={editFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0], "edit");
              e.target.value = "";
            }}
          />

          <div className="flex items-end gap-2">
            {mode === "chat" && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  disabled={isBusy}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                  aria-label="Upload image for vision analysis"
                  title="Upload image"
                >
                  <ImagePlus className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isBusy}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                  aria-label="Capture photo with camera"
                  title="Capture photo"
                >
                  <Camera className="h-5 w-5" />
                </button>
              </div>
            )}

            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={placeholderText}
              className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 px-1 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleDictation}
                disabled={isBusy || isTranscribing}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors ${
                  isRecording
                    ? "bg-red-600 text-white"
                    : "text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                }`}
                aria-label={isRecording ? "Stop dictation" : "Dictate message"}
                title={isRecording ? "Stop dictation" : "Voice dictation"}
              >
                {isTranscribing ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : isRecording ? (
                  <Square className="h-4 w-4" />
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900"
                  aria-label="Stop generating"
                  title="Stop generating"
                >
                  <Square className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={
                    isBusy ||
                    (mode === "chat" && !text.trim() && !chatImage) ||
                    (mode === "image_gen" && !text.trim()) ||
                    (mode === "image_edit" && (!text.trim() || !editSourceImage))
                  }
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#C2410C] text-white transition-colors hover:bg-[#9A3412] disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                  aria-label={
                    mode === "chat"
                      ? "Send message"
                      : mode === "image_gen"
                      ? "Generate image"
                      : "Apply image edit"
                  }
                >
                  {isBusy ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="flex items-center justify-between px-1 text-[11px] text-slate-400 dark:text-slate-500">
          <span>
            Supports Hindi, English &amp; regional languages · Paste or upload images
          </span>
          <button
            type="button"
            onClick={onOpenVoiceMode}
            className="font-medium text-[#C2410C] hover:underline dark:text-orange-400 whitespace-nowrap"
          >
            Open Voice Mode
          </button>
        </div>
      </div>
    </div>
  );
};
