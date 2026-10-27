"use client";

import React, { useState, useEffect } from "react";
import {
  Bell,
  Archive,
  ExternalLink,
  ThumbsUp,
  X,
  Pin,
  ShieldCheck,
  Building2,
  Calendar,
  Layers,
  RefreshCw,
  Loader2,
  FileSpreadsheet,
  Sparkles,
  Bot,
} from "lucide-react";
import type { CriticalCategory } from "@/lib/events/types";
import { scoreEventRelevance } from "@/lib/events/relevance-scoring";

export interface FeedEventItem {
  id: string;
  exchange: "BSE" | "NSE";
  ticker: string;
  companyName: string;
  headline: string;
  category: string;
  description?: string | null;
  pdfUrl?: string | null;
  filingTime: string | Date;
  isCritical?: boolean;
  criticalCategory?: string | null;
  score?: number;
  lane?: "priority" | "digest";
  sourceTier?: "tier_1_exchange" | "tier_2_regulatory" | "tier_3_media";
  isRelevant?: boolean;
}

interface EventFeedLanesProps {
  initialEvents?: FeedEventItem[];
  onUpdateModel?: (event: { ticker: string; companyName: string; headline: string }) => void;
  onAskAgent?: (event: { ticker: string; headline: string }) => void;
  onAskCopilot?: (event: { ticker: string; headline: string }) => void;
}

export function EventFeedLanes({
  initialEvents = [],
  onUpdateModel,
  onAskAgent,
  onAskCopilot,
}: EventFeedLanesProps) {
  const [activeLane, setActiveLane] = useState<"priority" | "digest">("priority");
  const [events, setEvents] = useState<FeedEventItem[]>(initialEvents);
  const [isLoading, setIsLoading] = useState<boolean>(initialEvents.length === 0);
  const [feedbackSuccess, setFeedbackSuccess] = useState<Record<string, string>>({});

  const fetchEvents = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/events?limit=40");
      const data = await res.json();
      if (res.ok && data.events) {
        const enriched: FeedEventItem[] = data.events.map((ev: FeedEventItem) => {
          const scoring = scoreEventRelevance({
            category: (ev.criticalCategory || undefined) as CriticalCategory | undefined,
            headline: ev.headline,
            isCoveredPilotCompany: true,
            hasAttachmentPdf: Boolean(ev.pdfUrl),
            sourceTier: ev.exchange === "BSE" || ev.exchange === "NSE" ? "tier_1_exchange" : "tier_3_media",
          });
          return {
            ...ev,
            score: scoring.score,
            lane: scoring.lane,
            sourceTier: "tier_1_exchange",
          };
        });
        setEvents(enriched);
      }
    } catch (err) {
      console.warn("Failed to fetch events:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialEvents.length === 0) {
      fetchEvents();
    }
  }, [fetchEvents, initialEvents.length]);

  const handleAction = async (eventId: string, action: "mark_relevant" | "dismiss" | "pin_to_note") => {
    try {
      const res = await fetch("/api/events/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, action }),
      });

      if (res.ok) {
        setFeedbackSuccess((prev) => ({
          ...prev,
          [eventId]: action === "mark_relevant" ? "Marked Relevant" : action === "dismiss" ? "Dismissed" : "Pinned",
        }));

        if (action === "dismiss") {
          setEvents((prev) => prev.filter((e) => e.id !== eventId));
        }
      }
    } catch (err) {
      console.error("Action error:", err);
    }
  };

  const priorityEvents = events.filter((e) => e.lane === "priority" || (e.score ?? 80) >= 70);
  const digestEvents = events.filter((e) => e.lane === "digest" || (e.score ?? 50) < 70);

  const displayedEvents = activeLane === "priority" ? priorityEvents : digestEvents;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header and Lane Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Exchange Announcement Feed</h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Stage 1 deterministic relevance scoring separating Priority alerts from Digest disclosures.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Lane Toggle Buttons */}
          <div className="flex p-0.5 rounded-lg bg-slate-100 text-xs font-semibold">
            <button
              onClick={() => setActiveLane("priority")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                activeLane === "priority"
                  ? "bg-white text-emerald-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Bell className="h-3.5 w-3.5 text-emerald-600" />
              Priority Lane ({priorityEvents.length})
            </button>
            <button
              onClick={() => setActiveLane("digest")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all ${
                activeLane === "digest"
                  ? "bg-white text-slate-900 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Archive className="h-3.5 w-3.5 text-slate-400" />
              Digest Lane ({digestEvents.length})
            </button>
          </div>

          <button
            onClick={fetchEvents}
            disabled={isLoading}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Feed List */}
      <div className="mt-4">
        {isLoading ? (
          <div className="py-8 flex items-center justify-center text-xs text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Loading exchange announcements...
          </div>
        ) : displayedEvents.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No announcements in the {activeLane} lane currently.
          </div>
        ) : (
          <div className="space-y-3">
            {displayedEvents.map((ev) => {
              const formattedDate = new Date(ev.filingTime).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={ev.id}
                  className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                    activeLane === "priority"
                      ? "border-emerald-200/80 bg-emerald-50/20 hover:bg-emerald-50/40"
                      : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                  }`}
                >
                  {/* Top Line: Company, Category, Source Tier, Timestamp */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                        {ev.ticker}
                      </span>
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        {ev.criticalCategory ? ev.criticalCategory.replace(/_/g, " ") : "GENERAL"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        <ShieldCheck className="h-3 w-3 text-emerald-600" />
                        Tier 1 {ev.exchange}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {formattedDate}
                      </span>
                      {ev.score != null && (
                        <span className="font-mono font-semibold text-slate-500">
                          Score: {ev.score}/100
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Headline */}
                  <h3 className="text-xs font-bold text-slate-900 leading-snug">
                    {ev.headline}
                  </h3>

                  {/* Company Name */}
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Building2 className="h-3 w-3 text-slate-400" />
                    {ev.companyName}
                  </p>

                  {/* Actions Bar */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {ev.pdfUrl && (
                        <a
                          href={ev.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors"
                        >
                          <ExternalLink className="h-3 w-3 text-slate-400" />
                          Filing PDF
                        </a>
                      )}
                      {feedbackSuccess[ev.id] && (
                        <span className="text-[10px] font-semibold text-emerald-600">
                          ✓ {feedbackSuccess[ev.id]}
                        </span>
                      )}
                    </div>

                    {/* Precision Feedback Controls (W9-4) */}
                    <div className="flex items-center gap-1.5">
                      {onUpdateModel && (
                        <button
                          onClick={() =>
                            onUpdateModel({
                              ticker: ev.ticker,
                              companyName: ev.companyName,
                              headline: ev.headline,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors cursor-pointer"
                          title="Open company model to calibrate from this filing"
                        >
                          <FileSpreadsheet className="h-3 w-3 text-indigo-600" />
                          Update Model
                        </button>
                      )}
                      {(onAskAgent || onAskCopilot) && (
                        <button
                          onClick={() => {
                            const payload = { ticker: ev.ticker, headline: ev.headline };
                            if (onAskAgent) onAskAgent(payload);
                            else if (onAskCopilot) onAskCopilot(payload);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors cursor-pointer"
                          title="Ask AI Research Agent about this announcement"
                        >
                          <Bot className="h-3 w-3 text-amber-600" />
                          <span>Ask Agent</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleAction(ev.id, "mark_relevant")}
                        title="Mark Relevant (Improves Precision Model)"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded border border-slate-200 transition-colors cursor-pointer"
                      >
                        <ThumbsUp className="h-3 w-3 text-slate-400 hover:text-emerald-600" />
                        Relevant
                      </button>
                      <button
                        onClick={() => handleAction(ev.id, "pin_to_note")}
                        title="Pin to Research Note"
                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleAction(ev.id, "dismiss")}
                        title="Dismiss Announcement"
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
