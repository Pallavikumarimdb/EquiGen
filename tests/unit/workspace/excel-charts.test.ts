import { describe, expect, it } from "vitest";
import {
  buildChartFromGridSelection,
  generateVersionedExcelWorkbook,
  normalizeWorkbookModel,
  resolveChartDataFromWorkbook,
} from "@/components/dashboard/workspace/financialModelData";

describe("Excel Chart Generation & Workbook Normalization", () => {
  it("preserves built-in charts on P&L across normalizeWorkbookModel", () => {
    const wb = normalizeWorkbookModel(generateVersionedExcelWorkbook("RELIANCE", "v3"));
    expect(wb["P&L"]?.charts?.length).toBeGreaterThan(0);

    const firstChart = wb["P&L"]!.charts![0];
    const resolved = resolveChartDataFromWorkbook(firstChart, wb, "P&L");
    expect(resolved.categories.length).toBeGreaterThan(0);
    expect(resolved.series.length).toBeGreaterThan(0);
  });

  it("generates an interactive chart from Assumptions A1:E6 range selection", () => {
    const wb = normalizeWorkbookModel(generateVersionedExcelWorkbook("RELIANCE", "v3"));
    const assumptions = wb["Assumptions"];
    expect(assumptions).toBeDefined();

    const { chart, error } = buildChartFromGridSelection(
      assumptions!,
      "Assumptions",
      { r1: 1, r2: 6, c1: 0, c2: 4, isMulti: true },
      1,
      "column"
    );

    expect(error).toBeUndefined();
    expect(chart).toBeDefined();
    expect(chart!.series.length).toBeGreaterThan(0);

    const resolved = resolveChartDataFromWorkbook(chart!, wb, "Assumptions");
    expect(resolved.categories.length).toBeGreaterThan(0);
    expect(resolved.series.some((s) => s.values.some((v) => v !== 0))).toBe(true);
  });

  it("auto-expands single-cell selection on a numeric table or returns a clear error", () => {
    const wb = normalizeWorkbookModel(generateVersionedExcelWorkbook("RELIANCE", "v3"));
    const assumptions = wb["Assumptions"];
    expect(assumptions).toBeDefined();

    // Selecting a single numeric data cell (B2) in Assumptions
    const result = buildChartFromGridSelection(
      assumptions!,
      "Assumptions",
      { r1: 2, r2: 2, c1: 1, c2: 1, isMulti: false },
      2,
      "column"
    );
    expect(Boolean(result.chart) || Boolean(result.error)).toBe(true);
  });
});

