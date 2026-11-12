import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";

/**
 * Generates clean, editable Markdown starter content for workspace Word/PDF templates
 * when an analyst opens Edit mode for the first time before making custom edits.
 */
export function getDefaultDocumentMarkdown(ticker: string, documentName: string): string {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const profile = getCompanyProfile(cleanTicker);
  const fin = profile.financials;
  const lower = documentName.toLowerCase();

  if (lower.includes("thesis") || lower.includes("memo") || lower.endsWith(".docx") || lower.endsWith(".md")) {
    return [
      `# ${profile.name} (${cleanTicker}) — Equity Research Initiation & Thesis`,
      ``,
      `**Sector:** ${profile.sector} | **Exchange:** ${cleanTicker} · BSE ${profile.bseScripCode} | **Reporting Period:** ${fin.period}`,
      ``,
      `## 1. Investment Thesis & Stance`,
      `- Consolidated revenue stands at **₹${fin.revenueCr.toLocaleString("en-IN")} Cr** with an operating margin of **${fin.operatingMarginPct.toFixed(1)}%**.`,
      `- Key structural growth catalysts remain intact as capital expenditure intensity moderates across core cash-generating divisions.`,
      `- Model cross-reference: Base-case revenue driver tracked at \`Assumptions!B2\` and consolidated EBITDA at \`P&L!B8\`.`,
      ``,
      `## 2. Quarterly Financial Snapshot (${fin.period})`,
      `| Metric | ${fin.period} | Preceding Quarter | YoY Quarter | Model Link |`,
      `| :--- | ---: | ---: | ---: | :--- |`,
      `| Revenue from Operations (₹ Cr) | ${fin.revenueCr.toLocaleString("en-IN")} | ${fin.prevQuarterRevenueCr.toLocaleString("en-IN")} | ${fin.yoyRevenueCr.toLocaleString("en-IN")} | Assumptions!B2 |`,
      `| EBITDA / Operating Profit (₹ Cr) | ${fin.operatingProfitCr.toLocaleString("en-IN")} | ${fin.prevQuarterOperatingProfitCr.toLocaleString("en-IN")} | ${fin.yoyOperatingProfitCr.toLocaleString("en-IN")} | P&L!B8 |`,
      `| Operating Margin (%) | ${fin.operatingMarginPct.toFixed(1)}% | ${(fin.operatingMarginPct - 0.3).toFixed(1)}% | ${(fin.operatingMarginPct - 0.2).toFixed(1)}% | P&L!B9 |`,
      ``,
      `## 3. Valuation & Key Risks`,
      `- **Valuation Approach:** Sum-of-the-Parts (SOTP) combined with 10-year Unlevered DCF (\`DCF Valuation!B8\`).`,
      `- **Downside Risks:** Competitive pricing pressure, commodity margin volatility, or higher-than-modeled working capital absorption.`,
      ``,
      `## 4. Analyst Working Notes`,
      `Write or paste your thesis revisions, channel checks, or management commentary here...`,
    ].join("\n");
  }

  return [
    `# ${documentName}`,
    ``,
    `**Issuer:** ${profile.name} (${cleanTicker}) | **Period:** ${fin.period}`,
    ``,
    `## Key Extracted Highlights`,
    `- Consolidated Revenue: ₹${fin.revenueCr.toLocaleString("en-IN")} Cr (\`Assumptions!B2\`)`,
    `- Operating Profit (EBITDA): ₹${fin.operatingProfitCr.toLocaleString("en-IN")} Cr (\`P&L!B8\`)`,
    `- Operating Margin: ${fin.operatingMarginPct.toFixed(1)}%`,
    ``,
    `## Research Annotations`,
    `Add manual commentary or structured excerpts below...`,
  ].join("\n");
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Extracts structured Markdown text from OOXML `word/document.xml`.
 */
export function parseWordDocumentXmlToMarkdown(xml: string): string {
  const paragraphs = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  const lines: string[] = [];

  for (const pXml of paragraphs) {
    const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/);
    const styleVal = styleMatch?.[1] || "";
    const textRuns = Array.from(pXml.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g)).map((m) =>
      decodeXmlEntities(m[1])
    );
    const lineText = textRuns.join("").trim();
    if (!lineText) {
      lines.push("");
      continue;
    }

    if (/Heading1|Title/i.test(styleVal)) {
      lines.push(`# ${lineText}`, "");
    } else if (/Heading2|Subtitle/i.test(styleVal)) {
      lines.push(`## ${lineText}`, "");
    } else if (/Heading3/i.test(styleVal)) {
      lines.push(`### ${lineText}`, "");
    } else if (/<w:numPr>/.test(pXml)) {
      lines.push(`- ${lineText}`);
    } else {
      lines.push(lineText);
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Zero-dependency browser & Node `.docx` (ZIP local-file scan) text extractor.
 * Reads `word/document.xml` from stored (method 0) or deflate-raw (method 8) ZIP entries.
 */
export async function extractTextFromDocxArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  let offset = 0;
  while (offset + 30 <= bytes.length) {
    // ZIP Local File Header signature: 0x04034b50
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;

    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    let compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);

    const nameStart = offset + 30;
    const fileName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;

    // If bit 3 (data descriptor) is set and compSize is 0, stop or scan next header
    if ((flags & 0x08) !== 0 && compSize === 0) {
      let nextHeader = dataStart;
      while (nextHeader + 4 <= bytes.length) {
        if (view.getUint32(nextHeader, true) === 0x08074b50) {
          compSize = nextHeader - dataStart;
          break;
        }
        if (view.getUint32(nextHeader, true) === 0x04034b50 || view.getUint32(nextHeader, true) === 0x02014b50) {
          compSize = nextHeader - dataStart;
          break;
        }
        nextHeader++;
      }
    }

    const dataEnd = Math.min(bytes.length, dataStart + compSize);
    if (fileName === "word/document.xml") {
      const payload = bytes.subarray(dataStart, dataEnd);
      if (method === 0) {
        return parseWordDocumentXmlToMarkdown(decoder.decode(payload));
      }
      if (method === 8 && typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("deflate-raw");
        const stream = new Blob([payload]).stream().pipeThrough(ds);
        const xmlText = await new Response(stream).text();
        return parseWordDocumentXmlToMarkdown(xmlText);
      }
    }

    if ((flags & 0x08) !== 0) {
      // Skip 12 or 16 byte data descriptor if present
      const descOffset = dataEnd;
      const hasSig = descOffset + 4 <= bytes.length && view.getUint32(descOffset, true) === 0x08074b50;
      offset = descOffset + (hasSig ? 16 : 12);
    } else {
      offset = dataEnd;
    }
  }

  return "";
}

/**
 * Exports plain / Markdown research content into a real Microsoft Word (.docx) Blob
 * using the `docx` OOXML builder.
 */
export async function exportMarkdownToDocxBlob(title: string, markdown: string): Promise<Blob> {
  const lines = markdown.split(/\r?\n/);
  const paragraphs: Paragraph[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      paragraphs.push(new Paragraph({ text: "" }));
      continue;
    }

    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(4).trim(),
          heading: HeadingLevel.HEADING_3,
        })
      );
    } else if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(3).trim(),
          heading: HeadingLevel.HEADING_2,
        })
      );
    } else if (line.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(2).trim(),
          heading: HeadingLevel.HEADING_1,
        })
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      paragraphs.push(
        new Paragraph({
          bullet: { level: 0 },
          children: parseInlineMarkdownRuns(line.slice(2).trim()),
        })
      );
    } else {
      paragraphs.push(
        new Paragraph({
          children: parseInlineMarkdownRuns(line),
        })
      );
    }
  }

  const doc = new Document({
    title,
    sections: [
      {
        children: paragraphs.length > 0 ? paragraphs : [new Paragraph({ text: title })],
      },
    ],
  });

  return Packer.toBlob(doc);
}

function parseInlineMarkdownRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      runs.push(new TextRun({ text: part.slice(2, -2), bold: true }));
    } else {
      runs.push(new TextRun({ text: part }));
    }
  }
  return runs;
}
