"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  AreaChart as AreaChartIcon,
  Plus,
  Trash2,
  X,
  Image as ImageIcon,
  AlignLeft,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  resolveChartDataFromWorkbook,
  type ExcelSheetChart,
  type ExcelSheetImage,
  type ExcelWorkbookModel,
} from "./financialModelData";

interface ExcelChartsPanelProps {
  sheetName: string;
  workbook: ExcelWorkbookModel;
  charts: ExcelSheetChart[];
  images?: ExcelSheetImage[];
  selectionLabel: string;
  notice?: string | null;
  onCreateChartFromSelection: (type?: ExcelSheetChart["type"]) => void;
  onChangeChartType: (chartId: string, nextType: ExcelSheetChart["type"]) => void;
  onDeleteChart: (chartId: string) => void;
  onClose: () => void;
}

function formatCompactAxisTick(val: number): string {
  const abs = Math.abs(val);
  if (abs === 0) return "0";
  if (abs < 1 && abs > 0) return `${(val * 100).toFixed(1)}%`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
  if (Number.isInteger(val)) return val.toLocaleString("en-IN");
  return val.toFixed(2);
}

interface SingleChartCardProps {
  chart: ExcelSheetChart;
  workbook: ExcelWorkbookModel;
  sheetName: string;
  isMaximized?: boolean;
  onChangeType: (nextType: ExcelSheetChart["type"]) => void;
  onDelete: () => void;
}

function SingleChartCard({
  chart,
  workbook,
  sheetName,
  isMaximized = false,
  onChangeType,
  onDelete,
}: SingleChartCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const resolved = useMemo(
    () => resolveChartDataFromWorkbook(chart, workbook, sheetName),
    [chart, workbook, sheetName]
  );

  const { categories, series } = resolved;
  const allValues = series.flatMap((s) => s.values);
  const rawMax = Math.max(0, ...allValues);
  const rawMin = Math.min(0, ...allValues);
  const span = Math.max(1e-6, rawMax - rawMin);
  const yMax = rawMax > 0 ? rawMax + span * 0.08 : 1;
  const yMin = rawMin < 0 ? rawMin - span * 0.08 : 0;
  const range = Math.max(1e-6, yMax - yMin);

  const svgW = isMaximized ? 640 : 460;
  const svgH = isMaximized ? 260 : 175;
  const padL = isMaximized ? 56 : 46;
  const padR = 16;
  const padT = 16;
  const padB = isMaximized ? 34 : 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const yToPx = (v: number) => padT + ((yMax - v) / range) * plotH;
  const zeroY = yToPx(0);

  const chartTypeButtons: Array<{
    type: ExcelSheetChart["type"];
    label: string;
    icon: React.ReactNode;
  }> = [
    { type: "column", label: "Column", icon: <BarChart3 className="w-3 h-3" /> },
    { type: "bar", label: "Bar", icon: <AlignLeft className="w-3 h-3" /> },
    { type: "line", label: "Line", icon: <LineChartIcon className="w-3 h-3" /> },
    { type: "area", label: "Area", icon: <AreaChartIcon className="w-3 h-3" /> },
    { type: "pie", label: "Pie", icon: <PieChartIcon className="w-3 h-3" /> },
  ];

  // Pie math for first series
  const pieSeries = series[0];
  const pieTotal = pieSeries
    ? pieSeries.values.reduce((acc, v) => acc + Math.max(0, v), 0)
    : 0;
  const piePalette = ["#107C41", "#2563EB", "#D97706", "#7C3AED", "#DC2626", "#0891B2", "#4F46E5"];

  return (
    <div className="bg-white border border-[#D5D0C5] rounded-lg p-2.5 flex flex-col gap-2 min-w-[340px] flex-1 shadow-2xs relative">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-[11px] font-bold text-[#1A1917] truncate">{chart.title}</h4>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {chartTypeButtons.map((btn) => (
            <button
              key={btn.type}
              type="button"
              onClick={() => onChangeType(btn.type)}
              title={`${btn.label} chart`}
              className={`p-1 rounded transition-colors cursor-pointer ${
                chart.type === btn.type
                  ? "bg-[#107C41] text-white"
                  : "text-[#6A655E] hover:bg-[#F4F1EA]"
              }`}
            >
              {btn.icon}
            </button>
          ))}
          <button
            type="button"
            onClick={onDelete}
            title="Remove chart"
            className="p-1 rounded text-[#8B8680] hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer ml-0.5"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full">
        {chart.type === "pie" && pieSeries && pieTotal > 0 ? (
          <div className={`flex items-center justify-center gap-4 ${isMaximized ? "h-[260px]" : "h-[175px]"}`}>
            <svg viewBox="0 0 160 160" className={isMaximized ? "w-52 h-52 shrink-0" : "w-36 h-36 shrink-0"}>
              {(() => {
                let startAngle = -Math.PI / 2;
                return pieSeries.values.map((rawVal, idx) => {
                  const v = Math.max(0, rawVal);
                  const sliceAngle = (v / pieTotal) * Math.PI * 2;
                  const endAngle = startAngle + sliceAngle;
                  const cx = 80;
                  const cy = 80;
                  const r = 64;
                  const ir = 30;
                  const x1 = cx + r * Math.cos(startAngle);
                  const y1 = cy + r * Math.sin(startAngle);
                  const x2 = cx + r * Math.cos(endAngle);
                  const y2 = cy + r * Math.sin(endAngle);
                  const ix1 = cx + ir * Math.cos(endAngle);
                  const iy1 = cy + ir * Math.sin(endAngle);
                  const ix2 = cx + ir * Math.cos(startAngle);
                  const iy2 = cy + ir * Math.sin(startAngle);
                  const largeArc = sliceAngle > Math.PI ? 1 : 0;
                  const d =
                    sliceAngle >= Math.PI * 1.999
                      ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                      : `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
                  startAngle = endAngle;
                  return (
                    <path
                      key={idx}
                      d={d}
                      fill={piePalette[idx % piePalette.length]}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="cursor-pointer transition-opacity hover:opacity-85"
                    />
                  );
                });
              })()}
            </svg>
            <div className="flex flex-col gap-1 max-h-[160px] overflow-y-auto pr-1 text-[10px]">
              {categories.map((cat, idx) => {
                const v = Math.max(0, pieSeries.values[idx] ?? 0);
                const share = pieTotal > 0 ? ((v / pieTotal) * 100).toFixed(1) : "0.0";
                return (
                  <div
                    key={idx}
                    className={`flex items-center gap-1.5 px-1 rounded ${
                      hoveredIdx === idx ? "bg-[#F4F1EA] font-semibold" : ""
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: piePalette[idx % piePalette.length] }}
                    />
                    <span className="truncate max-w-[110px] text-[#3F3C37]">{cat}</span>
                    <span className="font-mono text-[#6A655E] ml-auto">{share}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : chart.type === "bar" ? (
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className={`w-full overflow-visible ${isMaximized ? "h-[260px]" : "h-[175px]"}`}
          >
            {/* Horizontal Bar Chart */}
            {categories.map((cat, cIdx) => {
              const rowH = plotH / Math.max(1, categories.length);
              const barGroupH = Math.max(4, rowH * 0.72);
              const singleBarH = Math.max(3, barGroupH / Math.max(1, series.length));
              const yBase = padT + cIdx * rowH + (rowH - barGroupH) / 2;
              const maxCatChars = isMaximized ? 14 : 8;
              return (
                <g
                  key={cIdx}
                  onMouseEnter={() => setHoveredIdx(cIdx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  <text
                    x={padL - 5}
                    y={yBase + barGroupH / 2 + 3}
                    textAnchor="end"
                    className={`fill-[#6A655E] font-mono ${isMaximized ? "text-[10px]" : "text-[9px]"}`}
                  >
                    {cat.length > maxCatChars ? `${cat.slice(0, maxCatChars - 1)}…` : cat}
                  </text>
                  {series.map((ser, sIdx) => {
                    const val = ser.values[cIdx] ?? 0;
                    const w = (Math.max(0, val) / Math.max(1e-6, yMax)) * plotW;
                    return (
                      <rect
                        key={sIdx}
                        x={padL}
                        y={yBase + sIdx * singleBarH}
                        width={Math.max(1, w)}
                        height={Math.max(2, singleBarH - 1)}
                        rx={1.5}
                        fill={ser.color}
                        opacity={hoveredIdx === null || hoveredIdx === cIdx ? 0.92 : 0.45}
                      />
                    );
                  })}
                </g>
              );
            })}
          </svg>
        ) : (
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className={`w-full overflow-visible ${isMaximized ? "h-[260px]" : "h-[175px]"}`}
          >
            {/* Horizontal grid lines + Y ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const val = yMin + range * frac;
              const y = yToPx(val);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#ECE8DF"
                    strokeDasharray={frac === 0 ? undefined : "2 2"}
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#7A7569] text-[9px] font-mono"
                  >
                    {formatCompactAxisTick(val)}
                  </text>
                </g>
              );
            })}

            {/* Column Chart */}
            {chart.type === "column" &&
              categories.map((cat, cIdx) => {
                const slotW = plotW / Math.max(1, categories.length);
                const groupW = Math.min(48, slotW * 0.72);
                const barW = Math.max(4, (groupW - (series.length - 1) * 2) / Math.max(1, series.length));
                const xGroupStart = padL + cIdx * slotW + (slotW - groupW) / 2;
                return (
                  <g
                    key={cIdx}
                    onMouseEnter={() => setHoveredIdx(cIdx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={padL + cIdx * slotW}
                      y={padT}
                      width={slotW}
                      height={plotH}
                      fill={hoveredIdx === cIdx ? "rgba(16,124,65,0.05)" : "transparent"}
                    />
                    {series.map((ser, sIdx) => {
                      const val = ser.values[cIdx] ?? 0;
                      const yVal = yToPx(val);
                      const yTop = Math.min(zeroY, yVal);
                      const barH = Math.max(1.5, Math.abs(zeroY - yVal));
                      return (
                        <rect
                          key={sIdx}
                          x={xGroupStart + sIdx * (barW + 2)}
                          y={yTop}
                          width={barW}
                          height={barH}
                          rx={2}
                          fill={ser.color}
                          opacity={hoveredIdx === null || hoveredIdx === cIdx ? 0.92 : 0.45}
                        />
                      );
                    })}
                    <text
                      x={padL + cIdx * slotW + slotW / 2}
                      y={svgH - 10}
                      textAnchor="middle"
                      className={`fill-[#5A554E] font-mono ${isMaximized ? "text-[10px]" : "text-[9px]"}`}
                    >
                      {cat.length > (isMaximized ? 18 : 9)
                        ? `${cat.slice(0, isMaximized ? 17 : 8)}…`
                        : cat}
                    </text>
                  </g>
                );
              })}

            {/* Line / Area Charts */}
            {(chart.type === "line" || chart.type === "area") && (
              <>
                {series.map((ser, sIdx) => {
                  const pts = categories.map((_, cIdx) => {
                    const slotW = plotW / Math.max(1, categories.length);
                    const x = padL + cIdx * slotW + slotW / 2;
                    const y = yToPx(ser.values[cIdx] ?? 0);
                    return { x, y };
                  });
                  const linePath = pts
                    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
                    .join(" ");
                  const areaPath =
                    pts.length > 0
                      ? `${linePath} L ${pts[pts.length - 1].x} ${zeroY} L ${pts[0].x} ${zeroY} Z`
                      : "";
                  return (
                    <g key={sIdx}>
                      {chart.type === "area" && areaPath && (
                        <path d={areaPath} fill={ser.color} fillOpacity={0.18} />
                      )}
                      {linePath && (
                        <path
                          d={linePath}
                          fill="none"
                          stroke={ser.color}
                          strokeWidth={2}
                          strokeLinejoin="round"
                        />
                      )}
                      {pts.map((p, cIdx) => (
                        <circle
                          key={cIdx}
                          cx={p.x}
                          cy={p.y}
                          r={hoveredIdx === cIdx ? 4.5 : 3}
                          fill={ser.color}
                          stroke="#FFFFFF"
                          strokeWidth={1.2}
                        />
                      ))}
                    </g>
                  );
                })}
                {categories.map((cat, cIdx) => {
                  const slotW = plotW / Math.max(1, categories.length);
                  return (
                    <g
                      key={cIdx}
                      onMouseEnter={() => setHoveredIdx(cIdx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={padL + cIdx * slotW}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill="transparent"
                      />
                      <text
                        x={padL + cIdx * slotW + slotW / 2}
                        y={svgH - 10}
                        textAnchor="middle"
                        className={`fill-[#5A554E] font-mono ${isMaximized ? "text-[10px]" : "text-[9px]"}`}
                      >
                        {cat.length > (isMaximized ? 18 : 9)
                          ? `${cat.slice(0, isMaximized ? 17 : 8)}…`
                          : cat}
                      </text>
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        )}

        {/* Hover Value Callout */}
        {hoveredIdx !== null && categories[hoveredIdx] && (
          <div className="absolute top-1 right-1 bg-[#1A1917]/95 text-white rounded px-2 py-1 text-[10px] shadow-md pointer-events-none z-20">
            <div className="font-bold text-emerald-300 mb-0.5">{categories[hoveredIdx]}</div>
            {series.map((ser, sIdx) => (
              <div key={sIdx} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-zinc-200">
                  <span
                    className="w-2 h-2 rounded-full inline-block"
                    style={{ backgroundColor: ser.color }}
                  />
                  {ser.name}
                </span>
                <span className="font-mono font-semibold">
                  {formatCompactAxisTick(ser.values[hoveredIdx] ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legend */}
      {chart.type !== "pie" && (
        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#F0ECE3] text-[10px] text-[#5A554E]">
          {series.map((ser, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: ser.color }}
              />
              <span className={isMaximized ? "font-medium" : "truncate max-w-[160px] font-medium"}>
                {ser.name}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Full Data Values Table in Maximized View */}
      {isMaximized && categories.length > 0 && series.length > 0 && (
        <div className="mt-1 border border-[#E5E0D5] rounded-md overflow-x-auto bg-[#FAF8F3]">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0D5] bg-[#F4F1EA] text-[#5A554E]">
                <th className="text-left font-semibold px-2.5 py-1.5 whitespace-nowrap">Series</th>
                {categories.map((cat, idx) => (
                  <th
                    key={idx}
                    className={`text-right font-semibold px-2.5 py-1.5 whitespace-nowrap ${
                      hoveredIdx === idx ? "bg-emerald-50 text-emerald-900" : ""
                    }`}
                  >
                    {cat}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((ser, sIdx) => (
                <tr key={sIdx} className="border-b last:border-b-0 border-[#ECE8DF] hover:bg-white">
                  <td className="px-2.5 py-1.5 font-medium text-[#1A1917] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: ser.color }}
                      />
                      <span>{ser.name}</span>
                    </span>
                  </td>
                  {categories.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1.5 text-right font-mono text-[#2F2D29] whitespace-nowrap ${
                        hoveredIdx === cIdx ? "bg-emerald-50 font-semibold" : ""
                      }`}
                    >
                      {formatCompactAxisTick(ser.values[cIdx] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ExcelChartsPanel({
  sheetName,
  workbook,
  charts,
  images,
  selectionLabel,
  notice,
  onCreateChartFromSelection,
  onChangeChartType,
  onDeleteChart,
  onClose,
}: ExcelChartsPanelProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isMaximized) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMaximized(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMaximized]);

  const visualCount = charts.length + (images?.length || 0);

  const panelInner = (
    <div
      className={
        isMaximized
          ? "w-full h-full max-w-[1440px] bg-[#F4F1EA] border border-[#D5D0C5] rounded-xl shadow-2xl flex flex-col overflow-hidden"
          : "w-full"
      }
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          isMaximized
            ? "shrink-0 px-4 py-3 border-b border-[#D5D0C5] bg-[#FAF8F3]"
            : "mb-2"
        }`}
      >
        <div className="flex items-center gap-2">
          <BarChart3 className="w-3.5 h-3.5 text-[#107C41]" />
          <span className="text-[11px] font-bold text-[#1A1917]">
            Charts &amp; Visuals — {sheetName}
          </span>
          <span className="text-[10px] font-mono text-[#6A655E] bg-white px-1.5 py-0.5 rounded border border-[#D5D0C5]">
            Selection: {selectionLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCreateChartFromSelection("column")}
            className="flex items-center gap-1 px-2 h-6 text-[11px] font-semibold rounded bg-[#107C41] hover:bg-[#0D6635] text-white transition-colors cursor-pointer"
            title="Create interactive chart from currently selected cells"
          >
            <Plus className="w-3 h-3" />
            <span>Chart from Selection</span>
          </button>
          <button
            type="button"
            onClick={() => setIsMaximized((prev) => !prev)}
            className={`flex items-center gap-1 px-2 h-6 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
              isMaximized
                ? "bg-white text-[#1A1917] border-[#C8C2B6] hover:bg-[#F4F1EA]"
                : "bg-white text-[#3F3C37] border-[#D5D0C5] hover:bg-[#FAF8F3]"
            }`}
            title={isMaximized ? "Restore docked panel (Esc)" : "Maximize Charts & Visuals"}
            aria-label={isMaximized ? "Restore Charts & Visuals" : "Maximize Charts & Visuals"}
          >
            {isMaximized ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Restore</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" />
                <span>Maximize</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 h-6 w-6 flex items-center justify-center rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] transition-colors cursor-pointer"
            title="Close Charts & Visuals panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={isMaximized ? "flex-1 overflow-y-auto p-4" : ""}>
        {notice && (
          <div className="mb-2 px-3 py-1.5 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-medium">
            {notice}
          </div>
        )}

        {charts.length === 0 && (!images || images.length === 0) ? (
          <div className="bg-white border border-dashed border-[#C8C2B6] rounded-lg px-4 py-4 flex items-center justify-between gap-4">
            <div className="text-xs text-[#5A554E]">
              <div className="font-semibold text-[#1A1917] mb-0.5">
                No embedded charts on this worksheet yet
              </div>
              Highlight any metric table or range (e.g. labels + period values) and click{" "}
              <span className="font-semibold text-[#107C41]">Chart from Selection</span> to render live Column, Line, Area, Bar, or Pie visuals.
            </div>
            <button
              type="button"
              onClick={() => onCreateChartFromSelection("column")}
              className="shrink-0 flex items-center gap-1 px-3 h-7 text-[11px] font-bold rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Generate Visual</span>
            </button>
          </div>
        ) : (
          <div
            className={
              isMaximized
                ? `grid gap-4 ${visualCount <= 1 ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2"}`
                : "flex flex-wrap gap-2.5"
            }
          >
            {charts.map((chart) => (
              <SingleChartCard
                key={chart.id}
                chart={chart}
                workbook={workbook}
                sheetName={sheetName}
                isMaximized={isMaximized}
                onChangeType={(nextType) => onChangeChartType(chart.id, nextType)}
                onDelete={() => onDeleteChart(chart.id)}
              />
            ))}
            {images?.map((img, idx) => (
              <div
                key={`${img.name}-${idx}`}
                className={`bg-white border border-[#D5D0C5] rounded-lg p-2.5 flex flex-col gap-1.5 ${
                  isMaximized ? "min-w-0" : "min-w-[220px] max-w-[340px]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1A1917]">
                  <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="truncate">{img.name}</span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.dataUrl}
                  alt={img.name}
                  className={`${
                    isMaximized ? "max-h-[420px]" : "max-h-[175px]"
                  } object-contain rounded border border-[#F0ECE3]`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (isMaximized) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Charts and Visuals for ${sheetName}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setIsMaximized(false);
          }
        }}
        className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] p-4 md:p-6 flex items-center justify-center"
      >
        {panelInner}
      </div>
    );
  }

  return (
    <div className="shrink-0 bg-[#F4F1EA] border-t border-[#D5D0C5] px-3 py-2.5 max-h-[265px] overflow-y-auto">
      {panelInner}
    </div>
  );
}

