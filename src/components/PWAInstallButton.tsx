import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "header" | "banner" | "sidebar";
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "header",
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  const label =
    variant === "banner"
      ? "Install BHASHA AI on Home Screen"
      : variant === "sidebar"
      ? "Install App"
      : "Install App";

  return (
    <>
      {variant === "banner" ? (
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl border border-[#C2410C]/40 bg-orange-50/90 px-4 py-3 text-left transition-colors hover:bg-orange-100/80 dark:border-orange-500/30 dark:bg-orange-950/25 dark:hover:bg-orange-950/40"
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="BHASHA AI icon"
              className="h-9 w-9 shrink-0 rounded-xl border border-slate-700/40 object-cover"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {label}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                Add to Android home screen for standalone full-screen launch
              </p>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap">
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </span>
        </button>
      ) : variant === "sidebar" ? (
        <button
          type="button"
          onClick={handleClick}
          className="mb-2 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#C2410C]/50 hover:text-[#C2410C] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-orange-500/40 dark:hover:text-orange-300 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#C2410C] dark:text-orange-400" />
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#C2410C] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] whitespace-nowrap shrink-0"
          aria-label="Install BHASHA AI on Home Screen"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Install App</span>
          <span className="sm:hidden">Install</span>
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#0F1521]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="BHASHA AI app icon"
                  className="h-10 w-10 rounded-xl border border-slate-700/40"
                />
                <div>
                  <h3
                    id="pwa-guide-title"
                    className="font-display text-base font-bold text-slate-900 dark:text-white"
                  >
                    Install BHASHA AI
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isIOS ? "iPhone & iPad (Safari)" : "Android Chrome"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li>
                  1. Tap the <strong>Share</strong> icon in the Safari toolbar.
                </li>
                <li>
                  2. Scroll down and select <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  3. Tap <strong>Add</strong> to launch BHASHA AI full-screen.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]" />
                  <span>
                    Open this page directly in <strong>Android Chrome</strong>{" "}
                    (outside embedded preview frames), then tap the{" "}
                    <strong>⋮ menu</strong>.
                  </span>
                </li>
                <li>
                  Tap <strong>Install app</strong> or{" "}
                  <strong>Add to Home screen</strong> for the standalone splash screen and app icon.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
