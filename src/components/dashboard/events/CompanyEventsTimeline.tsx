"use client";

import React, { useState } from "react";
import { CheckCircle2, AlertOctagon, ExternalLink, Globe } from "lucide-react";

export interface TimelineEvent {
  id: string;
  ticker?: string | null;
  headline: string;
  category: string;
  criticalCategory?: string | null;
  description?: string | null;
  pdfUrl?: string | null;
  filingTime: string | Date;
  isCritical: boolean;
  verified: boolean;
  source: "exchange_filing" | "news";
}

interface CompanyEventsTimelineProps {
  events: TimelineEvent[];
  ticker?: string;
}

export function CompanyEventsTimeline({ events, ticker }: CompanyEventsTimelineProps) {
  const [filter, setFilter] = useState<"all" | "critical" | "filings" | "news">("all");

  const filtered = events.filter((ev) => {
    if (filter === "critical") return ev.isCritical;
    if (filter === "filings") return ev.verified && ev.source === "exchange_filing";
    if (filter === "news") return !ev.verified || ev.source === "news";
    return true;
  });

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Corporate Disclosures & Event Feed {ticker ? `· ${ticker}` : ""}
          </h3>
          <p className="text-xs text-slate-500">
            Real-time exchange filings and news monitored directly from BSE/NSE.
          </p>
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-lg">
          <button
            onClick={() => setFilter("all")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              filter === "all" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All ({events.length})
          </button>
          <button
            onClick={() => setFilter("critical")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              filter === "critical" ? "bg-white text-amber-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Critical ({events.filter((e) => e.isCritical).length})
          </button>
          <button
            onClick={() => setFilter("filings")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              filter === "filings" ? "bg-white text-emerald-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Verified Filings
          </button>
          <button
            onClick={() => setFilter("news")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              filter === "news" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            News (Unverified)
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          No announcements match the selected filter.
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {filtered.map((ev) => (
            <div key={ev.id} className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3">
              <div className="mt-1">
                {ev.verified ? (
                  <span title="Verified Exchange Disclosure">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </span>
                ) : (
                  <span title="Unverified Web News">
                    <Globe className="h-4 w-4 text-slate-400" />
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {ev.isCritical && (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                      <AlertOctagon className="h-2.5 w-2.5" />
                      {ev.criticalCategory?.replace(/_/g, " ") || "CRITICAL"}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-medium ${
                      ev.verified
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {ev.verified ? "BSE Verified Filing" : "Unverified News"}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(ev.filingTime).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <p className="mt-1 text-xs font-semibold text-slate-900 leading-snug">
                  {ev.headline}
                </p>

                {ev.description && (
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                    {ev.description}
                  </p>
                )}
              </div>

              {ev.pdfUrl && (
                <div className="shrink-0 self-center">
                  <a
                    href={ev.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors shadow-2xs"
                  >
                    <ExternalLink className="h-3 w-3 text-slate-500" />
                    PDF
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
