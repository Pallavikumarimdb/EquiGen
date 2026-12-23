"use client";

import React, { useEffect, useState } from "react";
import { Download, Sparkles, X } from "lucide-react";

interface UpdateInfo {
  updateAvailable: boolean;
  currentVersion?: string;
  latestVersion?: string;
  downloadUrl?: string;
  releaseUrl?: string;
}

export function DesktopUpdateBanner() {
  const isDesktop = process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop";
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isDesktop || typeof window === "undefined") return;
    if (sessionStorage.getItem("equigen_update_dismissed") === "1") {
      setDismissed(true);
      return;
    }

    let cancelled = false;
    fetch("/api/desktop/update")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: UpdateInfo | null) => {
        if (!cancelled && data?.updateAvailable) {
          setUpdateInfo(data);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  if (!isDesktop || dismissed || !updateInfo?.updateAvailable) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem("equigen_update_dismissed", "1");
    } catch {
      // ignore
    }
  };

  return (
    <div className="w-full bg-emerald-950 text-emerald-50 border-b border-emerald-800/70 px-4 py-2 flex items-center justify-between gap-3 text-xs shrink-0 z-40">
      <div className="flex items-center gap-2 min-w-0">
        <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="truncate">
          <strong className="font-bold text-white">EquiGen Desktop v{updateInfo.latestVersion} is available</strong>{" "}
          <span className="text-emerald-200/90">(you are currently on v{updateInfo.currentVersion}).</span>
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <a
          href={updateInfo.downloadUrl || updateInfo.releaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#052e16] font-extrabold text-[11px] transition-colors"
        >
          <Download className="w-3 h-3" />
          <span>Download Update</span>
        </a>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss update notice"
          className="p-1 text-emerald-300/80 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
