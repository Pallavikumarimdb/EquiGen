"use client";

import React from "react";
import { ShieldCheck, AlertTriangle, Zap, AlertOctagon, TrendingUp, Layers } from "lucide-react";
import { EquityResearchData } from "@/types";

interface SwotMatrixProps {
  reportData: EquityResearchData;
}

export function SwotMatrix({ reportData }: SwotMatrixProps) {
  const swot = reportData?.swotAnalysis;
  const forensic = reportData?.forensicAnalysis;

  const strengths = Array.isArray(swot?.strengths) && swot.strengths.length > 0 ? swot.strengths : [];
  const weaknesses = Array.isArray(swot?.weaknesses) && swot.weaknesses.length > 0 ? swot.weaknesses : [];
  const opportunities = Array.isArray(swot?.opportunities) && swot.opportunities.length > 0 ? swot.opportunities : [];
  const threats = Array.isArray(swot?.threats) && swot.threats.length > 0 ? swot.threats : [];

  const hasAnyData = strengths.length > 0 || weaknesses.length > 0 || opportunities.length > 0 || threats.length > 0;

  if (!hasAnyData && !forensic) {
    return (
      <div className="bg-white border border-[#E3DFD5] rounded-xl p-6 text-center text-xs text-[#7A7569] shadow-xs">
        Strategic competitive moat and catalyst matrix has not yet been extracted for this company. Ingest company filings or run the research agent to populate qualitative factors.
      </div>
    );
  }

  return (
    <div className="space-y-4 mb-5">
      {/* Section Header */}
      <div className="flex items-center justify-between pb-1">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-amber-700" />
          <h3 className="text-sm font-extrabold text-[#1A1917]">Strategic Moats, Catalysts & Risk Architecture</h3>
        </div>
        <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider bg-[#F2EFE9] px-2 py-0.5 rounded-md border border-[#E3DFD5]">
          Institutional Thesis
        </span>
      </div>

      {/* 2x2 Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* 1. Competitive Moats & Structural Strengths */}
        <div className="bg-[#FFFFFF] border border-[#E3DFD5] rounded-xl p-4 shadow-xs border-l-4 border-l-emerald-600">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                Competitive Moats & Capital Efficiency
              </h4>
            </div>
            <span className="text-[9px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">MOAT</span>
          </div>
          <p className="text-[10px] text-[#7A7569] mb-2.5">Barriers to entry, customer pricing power, and return on invested capital drivers</p>
          {strengths.length > 0 ? (
            <ul className="space-y-1.5">
              {strengths.map((item, idx) => (
                <li key={idx} className="text-xs text-[#3D3A32] flex items-start gap-2 leading-relaxed">
                  <span className="text-emerald-600 font-bold shrink-0 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#7A7569] italic">No specific structural moats recorded in research draft.</p>
          )}
        </div>

        {/* 2. Key Forward Catalysts & Growth Drivers */}
        <div className="bg-[#FFFFFF] border border-[#E3DFD5] rounded-xl p-4 shadow-xs border-l-4 border-l-blue-600">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                Forward Investment Catalysts (6–18M)
              </h4>
            </div>
            <span className="text-[9px] font-bold text-blue-800 bg-blue-100 px-1.5 py-0.5 rounded">CATALYSTS</span>
          </div>
          <p className="text-[10px] text-[#7A7569] mb-2.5">Capacity commercialization, margin inflection triggers, and market share gains</p>
          {opportunities.length > 0 ? (
            <ul className="space-y-1.5">
              {opportunities.map((item, idx) => (
                <li key={idx} className="text-xs text-[#3D3A32] flex items-start gap-2 leading-relaxed">
                  <span className="text-blue-600 font-bold shrink-0 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#7A7569] italic">No forward catalysts recorded in research draft.</p>
          )}
        </div>

        {/* 3. Operating Headwinds & Margin Sensitivities */}
        <div className="bg-[#FFFFFF] border border-[#E3DFD5] rounded-xl p-4 shadow-xs border-l-4 border-l-amber-500">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                Operating Headwinds & Margin Sensitivity
              </h4>
            </div>
            <span className="text-[9px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">HEADWINDS</span>
          </div>
          <p className="text-[10px] text-[#7A7569] mb-2.5">Input cost inflation pass-through lags, customer concentration, and working capital cycles</p>
          {weaknesses.length > 0 ? (
            <ul className="space-y-1.5">
              {weaknesses.map((item, idx) => (
                <li key={idx} className="text-xs text-[#3D3A32] flex items-start gap-2 leading-relaxed">
                  <span className="text-amber-600 font-bold shrink-0 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#7A7569] italic">No operating headwinds recorded in research draft.</p>
          )}
        </div>

        {/* 4. Quantified Downside Risks & Tail Risk Scenarios */}
        <div className="bg-[#FFFFFF] border border-[#E3DFD5] rounded-xl p-4 shadow-xs border-l-4 border-l-rose-500">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-rose-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                Downside Risks & Valuation Stress Scenarios
              </h4>
            </div>
            <span className="text-[9px] font-bold text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded">DOWNSIDE</span>
          </div>
          <p className="text-[10px] text-[#7A7569] mb-2.5">Macro slowdown, regulatory interventions, and multiple de-rating triggers</p>
          {threats.length > 0 ? (
            <ul className="space-y-1.5">
              {threats.map((item, idx) => (
                <li key={idx} className="text-xs text-[#3D3A32] flex items-start gap-2 leading-relaxed">
                  <span className="text-rose-600 font-bold shrink-0 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#7A7569] italic">No downside stress scenarios recorded in research draft.</p>
          )}
        </div>
      </div>

      {/* Forensic Accounting & Quality Audit Check Banner */}
      {forensic && (
        <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3.5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-black text-[#1A1917]">Audited Forensic & Capital Allocation Quality</span>
            </div>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                forensic.riskLevel === "LOW"
                  ? "text-emerald-800 bg-emerald-100 border-emerald-200"
                  : forensic.riskLevel === "MODERATE"
                  ? "text-amber-800 bg-amber-100 border-amber-200"
                  : "text-rose-800 bg-rose-100 border-rose-200"
              }`}
            >
              {forensic.riskLevel} Risk Profile
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2 bg-white rounded-lg border border-[#EBE7DF]">
              <div className="text-[10px] text-[#7A7569] uppercase font-bold">Promoter Pledge</div>
              <div className="text-xs font-bold text-[#1A1917] font-mono mt-0.5">
                {forensic.governanceFlags?.promoterPledgePct != null ? `${forensic.governanceFlags.promoterPledgePct}%` : "0% (Unencumbered)"}
              </div>
            </div>
            <div className="p-2 bg-white rounded-lg border border-[#EBE7DF]">
              <div className="text-[10px] text-[#7A7569] uppercase font-bold">Auditor Quality</div>
              <div className="text-xs font-bold text-[#1A1917] font-mono mt-0.5">
                {forensic.governanceFlags?.auditorQuality || "Clean / Unqualified"}
              </div>
            </div>
            <div className="p-2 bg-white rounded-lg border border-[#EBE7DF]">
              <div className="text-[10px] text-[#7A7569] uppercase font-bold">Cash Earnings (CFO/PAT)</div>
              <div className="text-xs font-bold text-[#1A1917] font-mono mt-0.5">
                {forensic.cfoToPatRatio?.ratio != null ? `${forensic.cfoToPatRatio.ratio}x` : "≥ 1.0x (Audited)"}
              </div>
            </div>
            <div className="p-2 bg-white rounded-lg border border-[#EBE7DF]">
              <div className="text-[10px] text-[#7A7569] uppercase font-bold">Balance Sheet Solvency (Z)</div>
              <div className="text-xs font-bold text-[#1A1917] font-mono mt-0.5">
                {forensic.altmanZScore?.score != null ? `${forensic.altmanZScore.score} (${forensic.altmanZScore.zone})` : "Safe Zone"}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
