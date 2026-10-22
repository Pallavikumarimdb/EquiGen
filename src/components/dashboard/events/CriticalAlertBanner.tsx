"use client";

import React, { useState } from "react";
import { AlertCircle, ExternalLink, X, CheckCircle, FileText } from "lucide-react";

export interface AlertBannerEvent {
  id: string;
  ticker?: string | null;
  companyName: string;
  headline: string;
  category: string;
  criticalCategory?: string | null;
  pdfUrl?: string | null;
  filingTime: string | Date;
  verified: boolean;
}

interface CriticalAlertBannerProps {
  initialAlert?: AlertBannerEvent | null;
  onDismiss?: (eventId: string) => void;
  onAddToNote?: (eventId: string) => void;
}

export function CriticalAlertBanner({
  initialAlert,
  onDismiss,
  onAddToNote,
}: CriticalAlertBannerProps) {
  const [alert, setAlert] = useState<AlertBannerEvent | null>(initialAlert || null);
  const [isDismissing, setIsDismissing] = useState(false);

  if (!alert) return null;

  const handleDismiss = async () => {
    setIsDismissing(true);
    try {
      await fetch("/api/events/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: alert.id, action: "dismiss" }),
      });
      if (onDismiss) onDismiss(alert.id);
      setAlert(null);
    } catch (err) {
      console.warn("Failed to dismiss alert:", err);
    } finally {
      setIsDismissing(false);
    }
  };

  const handleAddToNote = async () => {
    try {
      await fetch("/api/events/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: alert.id, action: "pin_to_note" }),
      });
      if (onAddToNote) onAddToNote(alert.id);
    } catch (err) {
      console.warn("Failed to pin alert to note:", err);
    }
  };

  const criticalLabel = alert.criticalCategory
    ? alert.criticalCategory.replace(/_/g, " ").toUpperCase()
    : "CRITICAL EXCHANGE FILING";

  return (
    <div className="relative mb-4 overflow-hidden rounded-xl border border-amber-300 bg-linear-to-r from-amber-50 via-orange-50/50 to-amber-50/20 p-4 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white shadow-xs">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-amber-200/80 px-2 py-0.5 text-xs font-semibold text-amber-900 uppercase tracking-wide">
                {criticalLabel}
              </span>
              {alert.ticker && (
                <span className="font-mono text-xs font-bold text-slate-800">
                  {alert.ticker}
                </span>
              )}
              {alert.verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                  <CheckCircle className="h-3 w-3 text-emerald-600" />
                  Verified BSE/NSE Filing
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
              {alert.headline}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {alert.companyName} · Published{" "}
              {new Date(alert.filingTime).toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              IST
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {alert.pdfUrl && (
            <a
              href={alert.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
              Open Filing
            </a>
          )}
          <button
            onClick={handleAddToNote}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100/70 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-200/80 transition-colors"
          >
            <FileText className="h-3.5 w-3.5" />
            Add to Note
          </button>
          <button
            onClick={handleDismiss}
            disabled={isDismissing}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-amber-100 hover:text-slate-600 transition-colors"
            title="Dismiss Alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
