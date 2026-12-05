import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, X, Loader2 } from "lucide-react";
import { VoiceName } from "../types";
import { synthesizeSpeech, transcribeAudio } from "../lib/api";

interface VoiceModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  voiceName: VoiceName;
  onVoiceChange: (v: VoiceName) => void;
  onExecuteVoiceTurn: (transcript: string) => Promise<string>;
}

type VoicePhase = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

const VOICES: Array<{ id: VoiceName; label: string }> = [
  { id: "Kore", label: "Kore (Warm)" },
  { id: "Zephyr", label: "Zephyr (Bright)" },
  { id: "Puck", label: "Puck (Conversational)" },
  { id: "Charon", label: "Charon (Calm)" },
  { id: "Fenrir", label: "Fenrir (Deep)" },
];

export const VoiceModeModal: React.FC<VoiceModeModalProps> = ({
  isOpen,
  onClose,
  voiceName,
  onVoiceChange,
  onExecuteVoiceTurn,
}) => {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [handsFree, setHandsFree] = useState(true);
  const [audioLevel, setAudioLevel] = useState(0);
  const [lastUserText, setLastUserText] = useState("");
  const [lastAssistantText, setLastAssistantText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const voiceNameRef = useRef(voiceName);
  voiceNameRef.current = voiceName;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const cleanupMedia = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current = null;
    }
    setAudioLevel(0);
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupMedia();
      setPhase("idle");
      setErrorMsg(null);
    }
    return () => {
      cleanupMedia();
    };
  }, [isOpen]);

  const stopPlayback = () => {
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current = null;
    }
    setPhase("idle");
  };

  const startListening = async () => {
    if (!isOpenRef.current) return;
    cleanupMedia();
    setErrorMsg(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      // Live volume analyzer + silence auto-stop for hands-free dialogue
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      let heardSpeech = false;
      let silenceStartedAt: number | null = null;
      const startedAt = Date.now();

      const monitor = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") {
          return;
        }
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const avg = sum / dataArray.length;
        const normalized = Math.min(1, avg / 55);
        setAudioLevel(normalized);

        if (avg > 14) {
          heardSpeech = true;
          silenceStartedAt = null;
        } else if (handsFreeRef.current && heardSpeech && Date.now() - startedAt > 900) {
          if (silenceStartedAt === null) {
            silenceStartedAt = Date.now();
          } else if (Date.now() - silenceStartedAt > 1500) {
            recorder.stop();
            return;
          }
        }
        rafRef.current = requestAnimationFrame(monitor);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        if (audioCtxRef.current) {
          audioCtxRef.current.close().catch(() => {});
          audioCtxRef.current = null;
        }
        setAudioLevel(0);

        if (!isOpenRef.current) return;

        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setPhase("idle");
          return;
        }

        try {
          setPhase("transcribing");
          const reader = new FileReader();
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            reader.onerror = () => reject(new Error("Could not read recorded audio."));
            reader.onload = () => {
              const res = String(reader.result || "");
              resolve(res.split(",")[1] || "");
            };
            reader.readAsDataURL(blob);
          });

          const transcript = await transcribeAudio(audioBase64, mimeType);
          if (!transcript.trim()) {
            setPhase("idle");
            return;
          }

          setLastUserText(transcript);
          setPhase("thinking");

          const replyText = await onExecuteVoiceTurn(transcript);
          if (!isOpenRef.current) return;

          setLastAssistantText(replyText);
          setPhase("speaking");

          const audioUrl = await synthesizeSpeech(replyText, voiceNameRef.current);
          if (!isOpenRef.current) return;

          const audio = new Audio(audioUrl);
          playbackAudioRef.current = audio;
          audio.onended = () => {
            playbackAudioRef.current = null;
            if (!isOpenRef.current) return;
            if (handsFreeRef.current) {
              startListening();
            } else {
              setPhase("idle");
            }
          };
          audio.onerror = () => {
            playbackAudioRef.current = null;
            setPhase("idle");
          };
          await audio.play();
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : "Voice turn failed."
          );
          setPhase("idle");
        }
      };

      recorder.start();
      setPhase("listening");
      rafRef.current = requestAnimationFrame(monitor);
    } catch {
      setErrorMsg("Microphone permission is required for Voice Mode.");
      setPhase("idle");
    }
  };

  const handlePrimaryAction = () => {
    if (phase === "listening") {
      mediaRecorderRef.current?.stop();
    } else if (phase === "speaking") {
      stopPlayback();
    } else if (phase === "idle") {
      startListening();
    }
  };

  if (!isOpen) return null;

  const scale = phase === "listening" ? 1 + audioLevel * 0.35 : 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-mode-title"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F1521]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="voice-mode-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              BHASHA Voice Mode
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Speak naturally in English, Hindi, or regional Indian languages
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close Voice Mode"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Center Interactive Voice Ring */}
        <div className="flex flex-col items-center justify-center px-6 py-8">
          <div className="relative flex h-36 w-36 items-center justify-center">
            <div
              className={`absolute inset-0 rounded-full transition-transform duration-100 ${
                phase === "listening"
                  ? "bg-[#C2410C]/15 dark:bg-orange-500/20"
                  : phase === "speaking"
                  ? "bg-slate-900/10 dark:bg-white/10"
                  : "bg-slate-100 dark:bg-slate-800/60"
              }`}
              style={{ transform: `scale(${scale})` }}
            />
            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={phase === "transcribing" || phase === "thinking"}
              className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full text-white shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C2410C] ${
                phase === "listening"
                  ? "bg-[#C2410C] hover:bg-[#9A3412]"
                  : phase === "speaking"
                  ? "bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  : phase === "transcribing" || phase === "thinking"
                  ? "bg-slate-700 cursor-wait"
                  : "bg-slate-900 hover:bg-[#C2410C] dark:bg-[#C2410C] dark:hover:bg-[#9A3412]"
              }`}
              aria-label={
                phase === "listening"
                  ? "Send voice input"
                  : phase === "speaking"
                  ? "Stop audio playback"
                  : "Start speaking"
              }
            >
              {phase === "listening" ? (
                <Square className="h-7 w-7" />
              ) : phase === "transcribing" || phase === "thinking" ? (
                <Loader2 className="h-8 w-8 animate-spin" />
              ) : phase === "speaking" ? (
                <Volume2 className="h-8 w-8" />
              ) : (
                <Mic className="h-8 w-8" />
              )}
            </button>
          </div>

          <p className="mt-5 text-sm font-semibold text-slate-900 dark:text-white">
            {phase === "idle" && "Tap microphone to speak"}
            {phase === "listening" &&
              (handsFree ? "Listening... pause when finished or tap to send" : "Listening... tap to send")}
            {phase === "transcribing" && "Transcribing speech..."}
            {phase === "thinking" && "BHASHA AI is thinking..."}
            {phase === "speaking" && "Speaking response... tap to interrupt"}
          </p>

          {errorMsg && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {errorMsg}
            </p>
          )}

          {(lastUserText || lastAssistantText) && (
            <div className="mt-6 w-full space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left dark:border-slate-800 dark:bg-slate-900/60">
              {lastUserText && (
                <div>
                  <span className="text-[11px] font-semibold text-slate-400">
                    You
                  </span>
                  <p className="text-sm text-slate-800 dark:text-slate-200">
                    {lastUserText}
                  </p>
                </div>
              )}
              {lastAssistantText && (
                <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
                  <span className="text-[11px] font-semibold text-[#C2410C] dark:text-orange-400">
                    BHASHA AI
                  </span>
                  <p className="line-clamp-4 text-sm text-slate-700 dark:text-slate-300">
                    {lastAssistantText}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/50">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={handsFree}
              onChange={(e) => setHandsFree(e.target.checked)}
              className="h-4 w-4 accent-[#C2410C]"
            />
            <span>Hands-free continuous loop</span>
          </label>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Voice
            </span>
            <select
              value={voiceName}
              onChange={(e) => onVoiceChange(e.target.value as VoiceName)}
              aria-label="Assistant voice"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
