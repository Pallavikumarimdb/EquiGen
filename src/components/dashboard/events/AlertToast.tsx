"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, X, CheckCircle, ShieldAlert } from "lucide-react";

export interface ToastEvent {
  id: string;
  ticker?: string;
  companyName: string;
  headline: string;
  category: string;
  criticalCategory?: string;
  pdfUrl?: string;
  filingTime: string;
  isCritical: boolean;
  verified: boolean;
}

export function AlertToast() {
  const [activeAlerts, setActiveAlerts] = useState<ToastEvent[]>([]);

  useEffect(() => {
    // Only connect in browser environment
    if (typeof window === "undefined") return;

    let eventSource: EventSource | null = null;
    let retryTimeout: NodeJS.Timeout | null = null;

    function connect() {
      eventSource = new EventSource("/api/events/stream?criticalOnly=true");

      eventSource.addEventListener("market_event", (e) => {
        try {
          const parsed = JSON.parse(e.data) as ToastEvent;
          if (parsed && parsed.isCritical) {
            setActiveAlerts((prev) => {
              if (prev.some((a) => a.id === parsed.id)) return prev;
              return [parsed, ...prev.slice(0, 3)]; // Show up to 4 concurrent toasts
            });
          }
        } catch (err) {
          console.warn("[AlertToast] Parse error:", err);
        }
      });

      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        // Retry connection after 10s
        retryTimeout = setTimeout(connect, 10000);
      };
    }

    connect();

    return () => {
      if (retryTimeout) clearTimeout(retryTimeout);
      if (eventSource) eventSource.close();
    };
  }, []);

  const dismissToast = (id: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.id !== id));
    fetch("/api/events/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: id, action: "dismiss" }),
    }).catch(() => {});
  };

  if (activeAlerts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-md w-full pointer-events-none">
      {activeAlerts.map((alert) => (
        <div
          key={alert.id}
          className="pointer-events-auto transform transition-all duration-300 ease-out translate-y-0 opacity-100 rounded-xl border border-amber-300 bg-white/95 p-4 shadow-xl backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500 text-white">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {alert.ticker && (
                    <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded-sm">
                      {alert.ticker}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded-sm uppercase tracking-wide">
                    {alert.criticalCategory?.replace(/_/g, " ") || "CRITICAL EVENT"}
                  </span>
                  {alert.verified && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-medium">
                      <CheckCircle className="h-2.5 w-2.5" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-medium text-slate-800 line-clamp-2 leading-relaxed">
                  {alert.headline}
                </p>
                <p className="mt-1 text-[10px] text-slate-500">
                  {alert.companyName} · Detected just now
                </p>
              </div>
            </div>
            <button
              onClick={() => dismissToast(alert.id)}
              className="text-slate-400 hover:text-slate-600 transition-colors"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {alert.pdfUrl && (
            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <a
                href={alert.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-800 transition-colors"
              >
                View Exchange Filing PDF
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
