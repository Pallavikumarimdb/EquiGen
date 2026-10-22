import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { parseAndValidateExcelDrivers } from "@/lib/excel/excel-importer";
import { ExcelGenerationService } from "@/lib/excel/excel-generator";
import { DEFAULT_SAMPLE_REPORT } from "@/lib/report/sample-report";

describe("Excel Model Round-Trip Importer & Diff Validator (Week 10: W10-1)", () => {
  const excelGen = new ExcelGenerationService();

  it("successfully parses and validates an exported Excel workbook with edited driver cells", async () => {
    // 1. Generate baseline workbook
    const originalBuffer = await excelGen.generateReportExcel(DEFAULT_SAMPLE_REPORT, "draft");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(originalBuffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    const sheet = workbook.getWorksheet("Assumptions");
    expect(sheet).toBeDefined();

    // 2. Locate and modify volume growth from baseline to 12%
    let volRow: ExcelJS.Row | null = null;
    sheet!.eachRow((row) => {
      if (row.getCell(2).value === "vol_growth") {
        volRow = row;
      }
    });

    expect(volRow).not.toBeNull();
    // Edit the cell in column C
    volRow!.getCell(3).value = 0.12;

    // 3. Save modified workbook to buffer
    const modifiedBuffer = await workbook.xlsx.writeBuffer();

    // 4. Run importer
    const result = await parseAndValidateExcelDrivers(Buffer.from(modifiedBuffer));

    expect(result.success).toBe(true);
    expect(result.validationErrors).toHaveLength(0);
    expect(result.updatedDrivers.volumeGrowthRate).toBe(0.12);

    // Verify diff calculation
    const volDiff = result.diffs.find((d) => d.field === "volumeGrowthRate");
    expect(volDiff).toBeDefined();
    expect(volDiff?.newValue).toBe(0.12);
    expect(volDiff?.delta).toBeGreaterThan(0);

    // Verify valuation impact
    expect(result.valuationImpact).toBeDefined();
    expect(result.valuationImpact?.engine).toBe("three_statement_dcf");
    expect(typeof result.valuationImpact?.oldTargetPrice).toBe("number");
    expect(typeof result.valuationImpact?.newTargetPrice).toBe("number");
    expect(result.valuationImpact!.newTargetPrice).toBeGreaterThan(0);
  });

  it("fails closed on out-of-bounds invalid driver inputs", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Assumptions");

    // Add invalid tax rate (150%) and negative shares
    sheet.addRow(["Corporate Tax Rate", "tax_rate", 1.5, "%"]);
    sheet.addRow(["Diluted Shares", "shares_cr", -10, "Cr"]);
    sheet.addRow(["Equity Beta", "beta", 25.0, "x"]);

    const buffer = await workbook.xlsx.writeBuffer();
    const result = await parseAndValidateExcelDrivers(Buffer.from(buffer));

    expect(result.success).toBe(false);
    expect(result.validationErrors.length).toBeGreaterThanOrEqual(2);
    expect(result.validationErrors.some((e) => e.field === "tax_rate")).toBe(true);
    expect(result.validationErrors.some((e) => e.field === "shares_cr")).toBe(true);
    expect(result.validationErrors.some((e) => e.field === "beta")).toBe(true);
  });

  it("correctly simulates valuation impact for Banking sector drivers", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Assumptions");

    sheet.addRow(["Sustainable ROE", "target_roe", 0.18, "%"]);
    sheet.addRow(["Net Interest Margin", "nim", 0.042, "%"]);
    sheet.addRow(["Credit Cost", "credit_cost", 0.007, "%"]);

    const buffer = await workbook.xlsx.writeBuffer();
    const result = await parseAndValidateExcelDrivers(Buffer.from(buffer), undefined, "banking");

    expect(result.success).toBe(true);
    expect(result.updatedDrivers.targetRoe).toBe(0.18);
    expect(result.updatedDrivers.nim).toBe(0.042);
    expect(result.valuationImpact).toBeDefined();
    expect(result.valuationImpact?.engine).toBe("banking_residual_income");
    expect(result.valuationImpact!.newTargetPrice).toBeGreaterThan(0);
  });
});
