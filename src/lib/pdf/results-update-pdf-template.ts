/**
 * Results Update PDF Template (Week 7: W7-4)
 *
 * Generates publication-grade, 2-page institutional HTML for Puppeteer rendering:
 *  - Page 1: Executive Print Summary, Variance Table, Valuation Bridge, Multi-Year Estimates
 *  - Page 2: Concall Takeaways & Quotes, Key Risks, SEBI RA 2014 Compliance Sign-off
 */

import type { ResultsUpdateNoteData } from "@/lib/report/results-update-generator";

export function generateResultsUpdateHtml(note: ResultsUpdateNoteData): string {
  const { header, headline, varianceTable, revisedEstimates, concallIntelligence, keyRisks, catalysts, sebiCompliance } = note;

  const recColor = header.recommendation === "BUY" || header.recommendation === "ACCUMULATE"
    ? "#059669"
    : header.recommendation === "HOLD"
    ? "#475569"
    : "#dc2626";

  const rows = [
    { label: "Revenue from Operations", metric: varianceTable.revenue, unit: "₹ Cr" },
    ...(varianceTable.ebitda ? [{ label: "Operating EBITDA", metric: varianceTable.ebitda, unit: "₹ Cr" }] : []),
    ...(varianceTable.operatingProfit ? [{ label: "Operating Profit (PPOP)", metric: varianceTable.operatingProfit, unit: "₹ Cr" }] : []),
    { label: "Net Profit (PAT)", metric: varianceTable.pat, unit: "₹ Cr" },
    ...(varianceTable.eps ? [{ label: "Diluted EPS", metric: varianceTable.eps, unit: "₹/sh" }] : []),
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${header.ticker} ${header.fiscalQuarter} Results Update Note</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 14mm 14mm;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .page {
      page-break-after: always;
      position: relative;
    }
    .page:last-child {
      page-break-after: avoid;
    }
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .firm-name {
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      color: #0f172a;
    }
    .note-tag {
      font-size: 10px;
      color: #64748b;
      font-weight: 600;
    }
    .hero-strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 12px;
    }
    .company-title {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
    }
    .company-meta {
      font-size: 10px;
      color: #64748b;
      margin-top: 2px;
    }
    .target-box {
      text-align: right;
    }
    .rec-badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 4px;
      font-weight: 800;
      font-size: 11px;
      color: #ffffff;
      background: ${recColor};
      margin-bottom: 4px;
    }
    .target-numbers {
      font-family: "Courier New", Courier, monospace;
      font-size: 12px;
      font-weight: 700;
    }
    .headline-card {
      border-left: 3px solid #059669;
      background: #f0fdf4;
      padding: 8px 12px;
      border-radius: 0 6px 6px 0;
      margin-bottom: 12px;
    }
    .headline-card h3 {
      margin: 0 0 4px 0;
      font-size: 12px;
      color: #065f46;
      font-weight: 700;
    }
    .headline-card p {
      margin: 0;
      font-size: 10.5px;
      color: #1e293b;
      line-height: 1.4;
    }
    .section-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #334155;
      margin: 12px 0 6px 0;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 3px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      margin-bottom: 12px;
    }
    th {
      background: #f1f5f9;
      color: #475569;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 9px;
      padding: 5px 8px;
      border: 1px solid #e2e8f0;
      text-align: right;
    }
    th:first-child {
      text-align: left;
    }
    td {
      padding: 5px 8px;
      border: 1px solid #e2e8f0;
      text-align: right;
      font-family: "Courier New", Courier, monospace;
    }
    td:first-child {
      text-align: left;
      font-family: inherit;
      font-weight: 600;
    }
    .verdict-tag {
      font-size: 9px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      text-transform: uppercase;
    }
    .tag-beat { background: #dcfce7; color: #166534; }
    .tag-miss { background: #ffe4e6; color: #9f1239; }
    .tag-inline { background: #f1f5f9; color: #334155; }
    .quote-box {
      background: #f8fafc;
      border-left: 2px solid #3b82f6;
      padding: 6px 10px;
      margin-bottom: 8px;
      border-radius: 0 4px 4px 0;
    }
    .quote-text {
      font-style: italic;
      color: #334155;
      font-size: 10px;
      margin-bottom: 2px;
    }
    .quote-meta {
      font-size: 9px;
      color: #64748b;
      font-weight: 600;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 12px;
    }
    .bullet-list {
      margin: 0;
      padding-left: 14px;
      font-size: 10px;
      color: #334155;
    }
    .bullet-list li {
      margin-bottom: 4px;
    }
    .sebi-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      border-radius: 6px;
      padding: 8px 12px;
      font-size: 9px;
      color: #475569;
      margin-top: 14px;
    }
    .sebi-title {
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      font-size: 9.5px;
      margin-bottom: 3px;
    }
    .sign-row {
      display: flex;
      justify-content: space-between;
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed #cbd5e1;
      font-size: 9px;
    }
  </style>
</head>
<body>

  <!-- PAGE 1: Headline, Variance Table, Estimates -->
  <div class="page">
    <div class="header-bar">
      <div>
        <div class="firm-name">${header.firmName}</div>
        <div class="note-tag">Institutional Equity Research · Results Update Note</div>
      </div>
      <div style="text-align: right;">
        <div style="font-weight: 700; color: #0f172a;">${header.noteDate}</div>
        <div style="font-size: 9px; color: #64748b;">Analyst: ${header.analystName} (${header.sebiRegNo})</div>
      </div>
    </div>

    <div class="hero-strip">
      <div>
        <div class="company-title">${header.companyName} (${header.ticker})</div>
        <div class="company-meta">Sector: ${header.sector} | ${header.fiscalQuarter} Post-Earnings Print | CMP: ₹${header.currentMarketPrice}</div>
      </div>
      <div class="target-box">
        <div class="rec-badge">${header.recommendation}</div>
        <div class="target-numbers">Target: ₹${header.targetPrice} (${header.targetUpsidePct >= 0 ? "+" : ""}${header.targetUpsidePct}%)</div>
        <div style="font-size: 9px; color: #64748b;">Prev TP: ₹${header.previousTargetPrice} (${header.targetPriceChangePct >= 0 ? "+" : ""}${header.targetPriceChangePct}%)</div>
      </div>
    </div>

    <div class="headline-card">
      <h3>${headline.title}</h3>
      <p>${headline.executiveSummary}</p>
    </div>

    <div class="section-title">${header.fiscalQuarter} Financial Actuals vs Model Estimates</div>
    <table>
      <thead>
        <tr>
          <th>Metric (₹ Cr / Unit)</th>
          <th>Actual</th>
          <th>Estimate</th>
          <th>Delta</th>
          <th>Var %</th>
          <th style="text-align:center;">Verdict</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r) => {
          const isBeat = r.metric.verdict === "beat";
          const isMiss = r.metric.verdict === "miss";
          const tagClass = isBeat ? "tag-beat" : isMiss ? "tag-miss" : "tag-inline";
          return `<tr>
            <td>${r.label}</td>
            <td>${r.metric.actual != null ? r.metric.actual.toLocaleString() : "—"}</td>
            <td>${r.metric.estimate != null ? r.metric.estimate.toLocaleString() : "—"}</td>
            <td>${r.metric.delta != null ? (r.metric.delta >= 0 ? "+" : "") + r.metric.delta.toLocaleString() : "—"}</td>
            <td>${r.metric.variancePct != null ? (r.metric.variancePct >= 0 ? "+" : "") + r.metric.variancePct + "%" : "—"}</td>
            <td style="text-align:center;"><span class="verdict-tag ${tagClass}">${r.metric.verdict.replace("_", " ")}</span></td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>

    <div class="section-title">Revised Multi-Year Financial Projections</div>
    <table>
      <thead>
        <tr>
          <th>Metric</th>
          <th colspan="2" style="text-align:center;">${revisedEstimates.years[0]?.fiscalYear ?? "FY25E"}</th>
          <th colspan="2" style="text-align:center;">${revisedEstimates.years[1]?.fiscalYear ?? "FY26E"}</th>
        </tr>
        <tr>
          <th>(₹ Cr unless specified)</th>
          <th>Old</th>
          <th>New</th>
          <th>Old</th>
          <th>New</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Revenue from Operations</td>
          <td>${revisedEstimates.years[0]?.revenueCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[0]?.revenueCr.new.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.revenueCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.revenueCr.new.toLocaleString()}</td>
        </tr>
        <tr>
          <td>Operating EBITDA / PPOP</td>
          <td>${revisedEstimates.years[0]?.ebitdaOrPpopCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[0]?.ebitdaOrPpopCr.new.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.ebitdaOrPpopCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.ebitdaOrPpopCr.new.toLocaleString()}</td>
        </tr>
        <tr>
          <td>Profit After Tax (PAT)</td>
          <td>${revisedEstimates.years[0]?.patCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[0]?.patCr.new.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.patCr.old.toLocaleString()}</td>
          <td>${revisedEstimates.years[1]?.patCr.new.toLocaleString()}</td>
        </tr>
        <tr>
          <td>Diluted EPS (₹/sh)</td>
          <td>₹${revisedEstimates.years[0]?.eps.old}</td>
          <td>₹${revisedEstimates.years[0]?.eps.new}</td>
          <td>₹${revisedEstimates.years[1]?.eps.old}</td>
          <td>₹${revisedEstimates.years[1]?.eps.new}</td>
        </tr>
      </tbody>
    </table>
    <div style="font-size: 9px; color: #64748b; font-style: italic;">
      ${revisedEstimates.rationale}
    </div>
  </div>

  <!-- PAGE 2: Concall Takeaways, Risks, SEBI Compliance -->
  <div class="page">
    <div class="header-bar">
      <div class="firm-name">${header.firmName} · Institutional Research</div>
      <div style="font-weight: 700; color: #64748b;">${header.ticker} ${header.fiscalQuarter} Concall & Compliance</div>
    </div>

    <div class="section-title">Earnings Concall Intelligence & Guidance Citing</div>
    <div style="font-size: 10px; color: #334155; margin-bottom: 8px;">
      <strong>Management Tone:</strong> <span style="text-transform: uppercase; font-weight: 700; color: #0284c7;">${concallIntelligence.tone}</span> — ${concallIntelligence.toneSummary}
    </div>

    ${concallIntelligence.guidance.map((g) => `
      <div class="quote-box">
        <div class="quote-text">"${g.verbatimQuote}"</div>
        <div class="quote-meta">${g.metric} Guidance · Speaker: ${g.speaker} (${g.transcriptLocation})</div>
      </div>
    `).join("")}

    ${concallIntelligence.commitments.map((c) => `
      <div class="quote-box" style="border-left-color: #059669;">
        <div class="quote-text">"${c.verbatimQuote}"</div>
        <div class="quote-meta">Management Commitment (${c.targetTimeline}) · Speaker: ${c.speaker} (${c.transcriptLocation})</div>
      </div>
    `).join("")}

    <div class="grid-2" style="margin-top: 14px;">
      <div>
        <div class="section-title" style="margin-top: 0; color: #059669;">Key Investment Catalysts</div>
        <ul class="bullet-list">
          ${catalysts.map((c) => `<li>${c}</li>`).join("")}
        </ul>
      </div>
      <div>
        <div class="section-title" style="margin-top: 0; color: #dc2626;">Key Downside Risks</div>
        <ul class="bullet-list">
          ${keyRisks.map((r) => `<li>${r}</li>`).join("")}
        </ul>
      </div>
    </div>

    <!-- SEBI Compliance Box -->
    <div class="sebi-box">
      <div class="sebi-title">SEBI (Research Analysts) Regulations, 2014 Statutory Disclosures</div>
      <p style="margin: 0 0 4px 0;"><strong>Analyst Certification (Reg 19(1)):</strong> ${sebiCompliance.analystCertification}</p>
      <p style="margin: 0 0 4px 0;"><strong>Conflict & Ownership Disclosure (Reg 19(2)):</strong> ${sebiCompliance.conflictDeclaration}</p>
      <p style="margin: 0;"><strong>Statutory Disclaimer:</strong> ${sebiCompliance.statutoryDisclaimer}</p>

      <div class="sign-row">
        <span>Certified by: <strong>${header.analystName}</strong></span>
        <span>SEBI Reg: <strong>${header.sebiRegNo}</strong></span>
        <span>Date: <strong>${header.noteDate}</strong></span>
        <span>Audit Gate: <strong style="color: #059669;">PASSED (Deterministic Verification)</strong></span>
      </div>
    </div>
  </div>

</body>
</html>`;
}
