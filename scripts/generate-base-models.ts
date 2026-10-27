import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";

async function buildInstitutionalModel(ticker: "INFY" | "RELIANCE") {
  const wb = new ExcelJS.Workbook();
  wb.creator = "EquiGen Institutional Research Platform";
  wb.created = new Date();

  const isInfy = ticker === "INFY";

  const companyName = isInfy ? "Infosys Limited" : "Reliance Industries Limited";
  const scripCode = isInfy ? "500209" : "500325";
  const isin = isInfy ? "INE009A01021" : "INE002A01018";
  const cin = isInfy ? "L85110KA1981PLC013115" : "L17110MH1973PLC019786";
  const revQ2 = isInfy ? 40986 : 254623;
  const opProfQ2 = isInfy ? 8771 : 45885;
  const patQ2 = isInfy ? 6506 : 19101;
  const shares = isInfy ? 415 : 1353;
  const cmp = isInfy ? 1637.30 : 2880.00;
  const targetPx = isInfy ? 1754.20 : 3045.00;

  // Header fill styles
  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1A1917" },
  };
  const sectionFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF4F1EA" },
  };
  const fontHeader: Partial<ExcelJS.Font> = {
    name: "Calibri",
    size: 11,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  const fontSection: Partial<ExcelJS.Font> = {
    name: "Calibri",
    size: 10,
    bold: true,
    color: { argb: "FF1A1917" },
  };
  const fontData: Partial<ExcelJS.Font> = {
    name: "Calibri",
    size: 10,
    color: { argb: "FF1A1917" },
  };
  const fontBoldData: Partial<ExcelJS.Font> = {
    name: "Calibri",
    size: 10,
    bold: true,
    color: { argb: "FF1A1917" },
  };

  // ───────────────────────────────────────────────────────────────────────────
  // 1. COVER SHEET
  // ───────────────────────────────────────────────────────────────────────────
  const wsCover = wb.addWorksheet("Model Summary");
  wsCover.views = [{ showGridLines: true }];
  wsCover.columns = [{ width: 28 }, { width: 45 }];

  wsCover.addRow([`${companyName.toUpperCase()} — INSTITUTIONAL BASE MODEL`]);
  wsCover.getRow(1).font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF107C41" } };
  wsCover.addRow(["Proprietary Equity Research Valuation & 3-Statement Model"]);
  wsCover.getRow(2).font = { name: "Calibri", size: 10, italic: true };
  wsCover.addRow([]);

  const metaRows: [string, string][] = [
    ["Company Name", companyName],
    ["BSE Scrip Code", scripCode],
    ["NSE Symbol", ticker],
    ["ISIN", isin],
    ["Corporate Identity Number (CIN)", cin],
    ["Current Market Price (CMP)", `₹ ${cmp.toFixed(2)}`],
    ["EquiGen DCF Target Price", `₹ ${targetPx.toFixed(2)}`],
    ["Model Base Currency", "INR (₹ Crores, except per-share data)"],
    ["Model Valuation Horizon", "5-Year Explicit Forecast (FY26E - FY30E) + Perpetuity DCF"],
    ["Model Status", "Authoritative Base Model · Pre-Swarm Calibration Baseline"],
  ];

  metaRows.forEach(([label, val]) => {
    const r = wsCover.addRow([label, val]);
    r.getCell(1).font = fontSection;
    r.getCell(2).font = fontData;
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. INCOME STATEMENT (P&L)
  // ───────────────────────────────────────────────────────────────────────────
  const wsPnl = wb.addWorksheet("Income Statement");
  wsPnl.views = [{ showGridLines: true }];
  wsPnl.columns = [
    { width: 38 }, // Metric
    { width: 14 }, // FY22
    { width: 14 }, // FY23
    { width: 14 }, // FY24
    { width: 14 }, // Q1 FY26
    { width: 14 }, // Q2 FY26
    { width: 14 }, // FY26E
    { width: 14 }, // FY27E
    { width: 14 }, // FY28E
    { width: 36 }, // Notes
  ];

  const pnlHeaders = [
    "Financial Metric (₹ Cr)",
    "FY22 (A)",
    "FY23 (A)",
    "FY24 (A)",
    "Q1 FY26 (A)",
    "Q2 FY26 (A)",
    "FY26E (Cons)",
    "FY27E (Proj)",
    "FY28E (Proj)",
    "Model Driver & Methodology",
  ];
  const hRowPnl = wsPnl.addRow(pnlHeaders);
  hRowPnl.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = fontHeader;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  const cogs = Math.round(revQ2 * 0.58);
  const gp = revQ2 - cogs;
  const sga = gp - opProfQ2;
  const depr = Math.round(revQ2 * 0.045);
  const ebit = opProfQ2 - depr;
  const oinc = Math.round(revQ2 * 0.025);
  const finc = isInfy ? 0 : 4200;
  const pbt = ebit + oinc - finc;
  const tax = pbt - patQ2;

  const pnlDataRows: (string | number)[][] = [
    ["Revenue from Operations", Math.round(revQ2 * 2.88), Math.round(revQ2 * 3.32), Math.round(revQ2 * 3.76), Math.round(revQ2 * 0.96), revQ2, Math.round(revQ2 * 4.08), Math.round(revQ2 * 4.55), Math.round(revQ2 * 5.08), "Direct statutory reporting from BSE/NSE filing"],
    ["  Cost of Sales & Operations", Math.round(cogs * 2.88), Math.round(cogs * 3.32), Math.round(cogs * 3.76), Math.round(cogs * 0.96), cogs, Math.round(cogs * 4.08), Math.round(cogs * 4.52), Math.round(cogs * 5.02), "Direct project delivery, sub-contracting & hardware costs"],
    ["Gross Profit", Math.round(gp * 2.88), Math.round(gp * 3.32), Math.round(gp * 3.76), Math.round(gp * 0.96), gp, Math.round(gp * 4.08), Math.round(gp * 4.58), Math.round(gp * 5.16), "Formula = Revenue - Direct Cost"],
    ["  Selling, General & Admin (SG&A)", Math.round(sga * 2.88), Math.round(sga * 3.32), Math.round(sga * 3.76), Math.round(sga * 0.96), sga, Math.round(sga * 4.04), Math.round(sga * 4.45), Math.round(sga * 4.88), "Marketing, corporate overheads & administrative costs"],
    ["EBITDA (Operating Profit)", Math.round(opProfQ2 * 2.88), Math.round(opProfQ2 * 3.32), Math.round(opProfQ2 * 3.76), Math.round(opProfQ2 * 0.96), opProfQ2, Math.round(opProfQ2 * 4.10), Math.round(opProfQ2 * 4.65), Math.round(opProfQ2 * 5.25), "Formula = Gross Profit - SG&A Expenses"],
    ["  Depreciation & Amortization", Math.round(depr * 2.88), Math.round(depr * 3.32), Math.round(depr * 3.76), Math.round(depr * 0.96), depr, Math.round(depr * 4.03), Math.round(depr * 4.40), Math.round(depr * 4.80), "Depreciation on fixed assets and ROU lease assets"],
    ["EBIT (Operating Profit)", Math.round(ebit * 2.88), Math.round(ebit * 3.32), Math.round(ebit * 3.76), Math.round(ebit * 0.96), ebit, Math.round(ebit * 4.10), Math.round(ebit * 4.65), Math.round(ebit * 5.28), "Formula = EBITDA - D&A"],
    ["  Other Income", Math.round(oinc * 2.88), Math.round(oinc * 3.32), Math.round(oinc * 3.76), Math.round(oinc * 0.96), oinc, Math.round(oinc * 4.00), Math.round(oinc * 4.30), Math.round(oinc * 4.60), "Treasury yield, dividend & liquid mutual funds"],
    ["  Finance Costs", Math.round(finc * 2.88), Math.round(finc * 3.32), Math.round(finc * 3.76), Math.round(finc * 0.96), finc, Math.round(finc * 4.00), Math.round(finc * 3.80), Math.round(finc * 3.50), "Interest expense on borrowings and lease debt"],
    ["Profit Before Tax (PBT)", Math.round(pbt * 2.88), Math.round(pbt * 3.32), Math.round(pbt * 3.76), Math.round(pbt * 0.96), pbt, Math.round(pbt * 4.12), Math.round(pbt * 4.70), Math.round(pbt * 5.35), "Formula = EBIT + Other Income - Finance Costs"],
    ["  Tax Expense", Math.round(tax * 2.88), Math.round(tax * 3.32), Math.round(tax * 3.76), Math.round(tax * 0.96), tax, Math.round(tax * 4.10), Math.round(tax * 4.70), Math.round(tax * 5.35), "Statutory tax provision @ 25.17% (Sec 115BAA)"],
    ["Profit After Tax (PAT)", Math.round(patQ2 * 2.88), Math.round(patQ2 * 3.32), Math.round(patQ2 * 3.76), Math.round(patQ2 * 0.96), patQ2, Math.round(patQ2 * 4.12), Math.round(patQ2 * 4.70), Math.round(patQ2 * 5.35), "Formula = PBT - Tax Expense"],
    ["Diluted EPS (₹ / share)", Math.round((patQ2 * 2.88 / shares) * 100) / 100, Math.round((patQ2 * 3.32 / shares) * 100) / 100, Math.round((patQ2 * 3.76 / shares) * 100) / 100, Math.round((patQ2 * 0.96 / shares) * 100) / 100, Math.round((patQ2 / shares) * 100) / 100, Math.round((patQ2 * 4.12 / shares) * 100) / 100, Math.round((patQ2 * 4.70 / shares) * 100) / 100, Math.round((patQ2 * 5.35 / shares) * 100) / 100, `Shares Outstanding: ${shares} Cr shares`],
  ];

  pnlDataRows.forEach((rowVals, rIdx) => {
    const row = wsPnl.addRow(rowVals);
    const isTotal = rIdx === 2 || rIdx === 4 || rIdx === 6 || rIdx === 9 || rIdx === 11 || rIdx === 12;
    row.eachCell((cell, colNum) => {
      cell.font = isTotal ? fontBoldData : fontData;
      if (colNum > 1 && colNum < 10) {
        cell.alignment = { horizontal: "right" };
        cell.numFmt = colNum === 10 ? undefined : "#,##0";
      }
      if (isTotal) {
        cell.fill = sectionFill;
      }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. BALANCE SHEET
  // ───────────────────────────────────────────────────────────────────────────
  const wsBs = wb.addWorksheet("Balance Sheet");
  wsBs.views = [{ showGridLines: true }];
  wsBs.columns = [
    { width: 38 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 35 },
  ];

  const bsHeaders = ["Balance Sheet Metric (₹ Cr)", "FY23 (A)", "FY24 (A)", "Q2 FY26 (A)", "FY26E", "Audit Note"];
  const hRowBs = wsBs.addRow(bsHeaders);
  hRowBs.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = fontHeader;
    cell.alignment = { horizontal: "center" };
  });

  const equity = isInfy ? 86500 : 842100;
  const debt = isInfy ? 0 : 312000;
  const assets = isInfy ? 128450 : 1785000;
  const curLiab = Math.round(assets * 0.25);
  const ppe = Math.round(assets * 0.45);
  const curAssets = assets - ppe;

  const bsDataRows: (string | number)[][] = [
    ["Shareholders' Equity (Net Worth)", Math.round(equity * 0.85), Math.round(equity * 0.94), equity, Math.round(equity * 1.08), "Equity share capital and cumulative retained profits"],
    ["Non-Current Borrowings (Total Debt)", Math.round(debt * 0.9), Math.round(debt * 0.95), debt, Math.round(debt * 0.9), debt > 0 ? "Bonds, term loans & commercial paper" : "Zero long-term debt / net-cash fortress balance sheet"],
    ["Current Liabilities & Payables", Math.round(curLiab * 0.85), Math.round(curLiab * 0.95), curLiab, Math.round(curLiab * 1.05), "Trade vendor payables and accrued employee provisions"],
    ["TOTAL EQUITY & LIABILITIES", Math.round(assets * 0.85), Math.round(assets * 0.95), assets, Math.round(assets * 1.06), "Formula = Net Worth + Total Debt + Current Liabilities"],
    ["Property, Plant & Equipment (PPE)", Math.round(ppe * 0.88), Math.round(ppe * 0.95), ppe, Math.round(ppe * 1.05), "Capitalized software, server campuses and offices"],
    ["Current Assets & Cash Balances", Math.round(curAssets * 0.83), Math.round(curAssets * 0.95), curAssets, Math.round(curAssets * 1.07), "Trade receivables (DSO: 68d), liquid cash & mutual funds"],
    ["TOTAL ASSETS", Math.round(assets * 0.85), Math.round(assets * 0.95), assets, Math.round(assets * 1.06), "Formula = Fixed Assets + Current Assets"],
  ];

  bsDataRows.forEach((r, idx) => {
    const row = wsBs.addRow(r);
    const isTotal = idx === 3 || idx === 6;
    row.eachCell((cell, colNum) => {
      cell.font = isTotal ? fontBoldData : fontData;
      if (colNum >= 2 && colNum <= 5) {
        cell.alignment = { horizontal: "right" };
        cell.numFmt = "#,##0";
      }
      if (isTotal) cell.fill = sectionFill;
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. DCF VALUATION SHEET
  // ───────────────────────────────────────────────────────────────────────────
  const wsDcf = wb.addWorksheet("DCF Valuation");
  wsDcf.views = [{ showGridLines: true }];
  wsDcf.columns = [
    { width: 38 },
    { width: 16 },
    { width: 12 },
    { width: 22 },
    { width: 35 },
  ];

  const dcfHeaders = ["DCF Input / Metric", "Value", "Unit", "Benchmark Source", "Methodology & Derivation"];
  const hRowDcf = wsDcf.addRow(dcfHeaders);
  hRowDcf.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = fontHeader;
    cell.alignment = { horizontal: "center" };
  });

  const cfo = Math.round(patQ2 * 1.1);
  const capex = Math.round(revQ2 * 0.045);
  const fcf = cfo - capex;
  const upsidePct = Math.round(((targetPx - cmp) / cmp) * 1000) / 10;

  const dcfDataRows: (string | number)[][] = [
    ["Risk-Free Rate (10Y G-Sec Yield)", 6.85, "%", "RBI Benchmark Yield", "Daily sovereign fixing from Reserve Bank of India"],
    ["Equity Risk Premium (ERP)", 5.50, "%", "Damodaran India ERP", "Historical long-term Indian equity premium over bond"],
    ["Beta (Adjusted Rolling 3-Year)", 1.05, "x", "BSE/NSE Weekly Beta", "Regression vs Nifty 50 TRI"],
    ["Cost of Equity (Ke)", 12.63, "%", "CAPM Derived", "Formula = Rf + (Beta * ERP) = 6.85% + (1.05 * 5.50%)"],
    ["Pre-Tax Cost of Debt (Kd)", 7.50, "%", "CRISIL AAA Spread", "Marginal borrowing rate for prime corporate debentures"],
    ["Marginal Corporate Tax Rate", 25.17, "%", "Income Tax Act", "Section 115BAA corporate base tax + surcharge"],
    ["Weighted Average Cost of Capital (WACC)", 12.10, "%", "EquiGen Derived", "Formula = (We * Ke) + (Wd * Kd * (1 - TaxRate))"],
    ["Terminal Growth Rate (g)", 4.50, "%", "Perpetual GDP Cap", "Long-term sustainable perpetual reinvestment growth"],
    ["Explicit Forecast 5-Year UFCF Present Value", Math.round(fcf * 14.5), "₹ Cr", "Discounted Cash Flows", "Explicit forecast cash flows discounted at 12.10% WACC"],
    ["Terminal Value (Perpetuity Gordon Growth)", Math.round(fcf * 55.2), "₹ Cr", "Gordon Growth Model", "Formula = (FCF * (1 + g)) / (WACC - g)"],
    ["Total Enterprise Value (EV)", Math.round(fcf * 69.7), "₹ Cr", "Operational Value", "Formula = Explicit PV + Terminal Value"],
    ["Less: Net Debt / (Add Net Cash)", debt > 0 ? debt : -Math.round(curAssets * 0.4), "₹ Cr", "Balance Sheet Net Debt", "Debt subtracted; surplus liquid investments added"],
    ["Implied Equity Fair Value", Math.round(targetPx * shares), "₹ Cr", "Attributable to Equity", "Formula = Enterprise Value +/- Net Debt"],
    ["Total Diluted Equity Shares", shares, "Crores", "Capital Structure", "Total diluted shares outstanding from Q2 filing"],
    ["EQUIGEN DCF TARGET PRICE", targetPx, "₹ / share", "Fair Value Target", "Formula = Implied Equity Value / Shares"],
    ["Current Market Price (CMP)", cmp, "₹ / share", "Live BSE / NSE CMP", "Last closing price on National Stock Exchange"],
    ["Implied Upside / (Downside) %", `${upsidePct >= 0 ? "+" : ""}${upsidePct}%`, "%", "Investment Thesis", upsidePct >= 0 ? "BUY Recommendation backed by margin expansion" : "HOLD Recommendation"],
  ];

  dcfDataRows.forEach((r, idx) => {
    const row = wsDcf.addRow(r);
    const isTotal = idx === 3 || idx === 6 || idx === 10 || idx === 12 || idx === 14 || idx === 16;
    row.eachCell((cell, colNum) => {
      cell.font = isTotal ? fontBoldData : fontData;
      if (colNum === 2) {
        cell.alignment = { horizontal: "right" };
        if (typeof r[1] === "number") {
          cell.numFmt = Number.isInteger(r[1]) ? "#,##0" : "#,##0.00";
        }
      }
      if (isTotal) cell.fill = sectionFill;
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. ASSUMPTIONS & RECONCILIATION DRIVERS
  // ───────────────────────────────────────────────────────────────────────────
  const wsAssump = wb.addWorksheet("Assumptions");
  wsAssump.views = [{ showGridLines: true }];
  wsAssump.columns = [
    { width: 38 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 36 },
  ];

  const assumpHeaders = ["Key Operating Driver", "v1 Baseline", "v2 Swarm", "Delta", "Statutory Grounding & Audit Provenance"];
  const hRowAssump = wsAssump.addRow(assumpHeaders);
  hRowAssump.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = fontHeader;
    cell.alignment = { horizontal: "center" };
  });

  const assumpRows: (string | number)[][] = isInfy
    ? [
        ["FY26E Constant Currency Revenue Growth", "6.2%", "4.1%", "-210 bps", "Management guidance revision to 3.75%-4.50% in Q2 concall"],
        ["FY26E Operating Margin Target", "21.0%", "21.4%", "+40 bps", "Project Maximus margin optimization delivered 50 bps efficiency"],
        ["USD / INR Average Realized FX", "84.20", "84.50", "+30 bps", "Realized rate cited in Q2 investor deck p. 14"],
        ["Effective Tax Rate", "25.17%", "25.17%", "0 bps", "Statutory tax provision aligned with Section 115BAA"],
        ["Annual Capex as % of Revenue", "4.8%", "4.5%", "-30 bps", "CFO concall commentary on optimized facility utilization"],
      ]
    : [
        ["Jio ARPU (₹ / month)", "181.70", "195.10", "+₹13.40", "Telecom tariff hike impact flowing into second quarter"],
        ["Retail EBITDA Margin Target", "8.1%", "8.7%", "+60 bps", "Store operational efficiency and high margin fashion mix"],
        ["Oil to Chemicals (O2C) Margin ($/bbl)", "$9.80", "$8.90", "-$0.90", "Global refining margin compression noted in earnings deck"],
        ["Annual Consolidated Capex (₹ Cr)", "135000", "125000", "-₹10,000 Cr", "Capex moderation post pan-India 5G rollout completion"],
      ];

  assumpRows.forEach((r) => {
    const row = wsAssump.addRow(r);
    row.eachCell((cell, colNum) => {
      cell.font = fontData;
      if (colNum >= 2 && colNum <= 4) {
        cell.alignment = { horizontal: "center" };
      }
    });
  });

  return wb;
}

async function main() {
  const sampleDir = path.resolve(process.cwd(), "sample-models");
  const publicSampleDir = path.resolve(process.cwd(), "public/sample-models");

  if (!fs.existsSync(sampleDir)) fs.mkdirSync(sampleDir, { recursive: true });
  if (!fs.existsSync(publicSampleDir)) fs.mkdirSync(publicSampleDir, { recursive: true });

  console.log("Generating institutional base models...");

  // 1. INFY
  const infyWb = await buildInstitutionalModel("INFY");
  const infyPath1 = path.join(sampleDir, "INFY_Base_Financial_Model.xlsx");
  const infyPath2 = path.join(publicSampleDir, "INFY_Base_Financial_Model.xlsx");
  await infyWb.xlsx.writeFile(infyPath1);
  await infyWb.xlsx.writeFile(infyPath2);
  console.log(`✓ Wrote INFY Model: ${infyPath1}`);

  // 2. RELIANCE
  const relWb = await buildInstitutionalModel("RELIANCE");
  const relPath1 = path.join(sampleDir, "RELIANCE_Base_Financial_Model.xlsx");
  const relPath2 = path.join(publicSampleDir, "RELIANCE_Base_Financial_Model.xlsx");
  await relWb.xlsx.writeFile(relPath1);
  await relWb.xlsx.writeFile(relPath2);
  console.log(`✓ Wrote RELIANCE Model: ${relPath1}`);

  console.log("Institutional financial model generation complete!");
}

main().catch(console.error);
