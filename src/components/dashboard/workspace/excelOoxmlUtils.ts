/**
 * Lightweight, zero-dependency OOXML (.xlsx) archive reader for browser & Node.
 * Extracts:
 *  - Office theme palette (`xl/theme/theme1.xml`) & ECMA-376 tint math
 *  - BIFF8/OOXML indexed colors (0..65) & ARGB/RGB color strings
 *  - Embedded worksheet charts (`xl/charts/chart*.xml` via `xl/drawings/*.xml`)
 *  - Embedded worksheet images (`xl/media/*`)
 */

export interface ParsedChartSeriesRaw {
  name: string;
  nameFormula?: string;
  categoriesFormula?: string;
  valuesFormula?: string;
  categories: string[];
  values: number[];
  color?: string;
}

export interface ParsedOoxmlChartRaw {
  title: string;
  type: "column" | "bar" | "line" | "area" | "pie";
  anchorRow: number;
  anchorCol: number;
  series: ParsedChartSeriesRaw[];
}

export interface ParsedOoxmlImageRaw {
  name: string;
  dataUrl: string;
  anchorRow: number;
  anchorCol: number;
}

export interface ExtractedWorkbookVisuals {
  themePalette: string[];
  chartsBySheetName: Record<string, ParsedOoxmlChartRaw[]>;
  imagesBySheetName: Record<string, ParsedOoxmlImageRaw[]>;
}

// ECMA-376 / Office default theme palette ordered per Excel index lookup:
// 0: lt1, 1: dk1, 2: lt2, 3: dk2, 4..9: accent1..accent6, 10: hlink, 11: folHlink
export const DEFAULT_OFFICE_THEME_PALETTE: string[] = [
  "#FFFFFF", // 0 lt1
  "#000000", // 1 dk1
  "#E7E6E6", // 2 lt2
  "#44546A", // 3 dk2
  "#4472C4", // 4 accent1
  "#ED7D31", // 5 accent2
  "#A5A5A5", // 6 accent3
  "#FFC000", // 7 accent4 (Gold / Yellow)
  "#5B9BD5", // 8 accent5
  "#70AD47", // 9 accent6
  "#0563C1", // 10 hlink
  "#954F72", // 11 folHlink
];

// Standard BIFF8 / OOXML indexed color table (indices 0..65)
const OOXML_INDEXED_COLORS: Record<number, string> = {
  0: "#000000",
  1: "#FFFFFF",
  2: "#FF0000",
  3: "#00FF00",
  4: "#0000FF",
  5: "#FFFF00",
  6: "#FF00FF",
  7: "#00FFFF",
  8: "#000000",
  9: "#FFFFFF",
  10: "#FF0000",
  11: "#00FF00",
  12: "#0000FF",
  13: "#FFFF00",
  14: "#FF00FF",
  15: "#00FFFF",
  16: "#800000",
  17: "#008000",
  18: "#000080",
  19: "#808000",
  20: "#800080",
  21: "#008080",
  22: "#C0C0C0",
  23: "#808080",
  24: "#9999FF",
  25: "#993366",
  26: "#FFFFCC",
  27: "#CCFFFF",
  28: "#660066",
  29: "#FF8080",
  30: "#0066CC",
  31: "#CCCCFF",
  32: "#000080",
  33: "#FF00FF",
  34: "#FFFF00",
  35: "#00FFFF",
  36: "#800080",
  37: "#800000",
  38: "#008080",
  39: "#0000FF",
  40: "#00CCFF",
  41: "#CCFFFF",
  42: "#CCFFCC",
  43: "#FFFF99",
  44: "#99CCFF",
  45: "#FF99CC",
  46: "#CC99FF",
  47: "#FFCC99",
  48: "#3366FF",
  49: "#33CCCC",
  50: "#99CC00",
  51: "#FFCC00",
  52: "#FF9900",
  53: "#FF6600",
  54: "#666699",
  55: "#969696",
  56: "#003366",
  57: "#339966",
  58: "#003300",
  59: "#333300",
  60: "#993300",
  61: "#993366",
  62: "#333399",
  63: "#333333",
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function uint8ToString(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    const stream = new DecompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    void writer.write(copy).then(() => writer.close());
    const buf = await new Response(stream.readable).arrayBuffer();
    return new Uint8Array(buf);
  }
  return compressed;
}

/**
 * Reads all file entries from a ZIP buffer using its End-of-Central-Directory & Central Directory headers.
 */
export async function readXlsxZipEntries(
  arrayBuffer: ArrayBuffer
): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, Uint8Array>();

  if (bytes.length < 22) return entries;

  // Locate EOCD signature 0x06054b50 searching backward (max comment size 65KB)
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  let cursor = cdOffset;

  for (let idx = 0; idx < totalEntries && cursor + 46 <= bytes.length; idx++) {
    const sig = view.getUint32(cursor, true);
    if (sig !== 0x02014b50) break;

    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileName = new TextDecoder().decode(
      bytes.subarray(cursor + 46, cursor + 46 + nameLen)
    );
    cursor += 46 + nameLen + extraLen + commentLen;

    if (fileName.endsWith("/") || localHeaderOffset + 30 > bytes.length) continue;
    const localSig = view.getUint32(localHeaderOffset, true);
    if (localSig !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = Math.min(bytes.length, dataStart + compressedSize);
    const slice = bytes.subarray(dataStart, dataEnd);

    if (method === 0) {
      entries.set(fileName, slice);
    } else if (method === 8) {
      try {
        entries.set(fileName, await inflateRawBytes(slice));
      } catch (_err) {
        // Ignore malformed entry so the rest of the workbook loads cleanly
      }
    }
  }

  return entries;
}

/**
 * ECMA-376 OOXML luminance tint transformation in HSL space (-1.0 to +1.0).
 */
export function applyExcelTint(hex: string, tint?: number): string {
  if (typeof tint !== "number" || Math.abs(tint) < 0.001) return hex;
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return hex;

  let r = parseInt(clean.slice(0, 2), 16) / 255;
  let g = parseInt(clean.slice(2, 4), 16) / 255;
  let b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }

  if (tint < 0) {
    l = l * (1 + tint);
  } else {
    l = l * (1 - tint) + tint;
  }
  l = Math.max(0, Math.min(1, l));

  const hue2rgb = (p: number, q: number, tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v * 255)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export interface ExcelColorInput {
  argb?: string;
  rgb?: string;
  theme?: number;
  tint?: number;
  indexed?: number;
}

/**
 * Resolves any OOXML/ExcelJS color specification (`argb`, `theme + tint`, or `indexed`)
 * into a crisp CSS hex color string.
 */
export function resolveExcelColor(
  color: ExcelColorInput | undefined,
  themePalette: string[] = DEFAULT_OFFICE_THEME_PALETTE,
  options?: { treatBlackAsUndefined?: boolean }
): string | undefined {
  if (!color || typeof color !== "object") return undefined;

  let baseHex: string | undefined;

  const rawRgb = color.argb || color.rgb;
  if (rawRgb && typeof rawRgb === "string") {
    const clean = rawRgb.trim().replace(/^#/, "");
    if (clean.length === 8) {
      // Alpha byte "00" means transparent in OOXML
      if (clean.slice(0, 2).toUpperCase() === "00") return undefined;
      baseHex = `#${clean.slice(2).toUpperCase()}`;
    } else if (clean.length === 6) {
      baseHex = `#${clean.toUpperCase()}`;
    }
  } else if (typeof color.theme === "number") {
    baseHex = themePalette[color.theme] || DEFAULT_OFFICE_THEME_PALETTE[color.theme];
  } else if (typeof color.indexed === "number") {
    // Index 64/65 are Excel system automatic foreground/background
    if (color.indexed === 64 || color.indexed === 65) return undefined;
    baseHex = OOXML_INDEXED_COLORS[color.indexed];
  }

  if (!baseHex) return undefined;
  const tinted = applyExcelTint(baseHex, color.tint);
  if (options?.treatBlackAsUndefined && tinted === "#000000") {
    return undefined;
  }
  return tinted;
}

/**
 * Computes relative luminance (0..1) of a CSS hex color for contrast text selection.
 */
export function isDarkHexColor(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum < 0.42;
}

/**
 * Extracts Office theme palette from `xl/theme/theme1.xml` with Excel's lt1/dk1 ordering.
 */
export function extractThemeColorsFromZip(entries: Map<string, Uint8Array>): string[] {
  const palette = [...DEFAULT_OFFICE_THEME_PALETTE];
  const themeEntry = entries.get("xl/theme/theme1.xml");
  if (!themeEntry) return palette;

  const xml = uint8ToString(themeEntry);
  const slotNames = [
    "lt1",
    "dk1",
    "lt2",
    "dk2",
    "accent1",
    "accent2",
    "accent3",
    "accent4",
    "accent5",
    "accent6",
    "hlink",
    "folHlink",
  ];

  slotNames.forEach((slot, idx) => {
    const tagRegex = new RegExp(`<a:${slot}>([\\s\\S]*?)</a:${slot}>`, "i");
    const match = xml.match(tagRegex);
    if (!match) return;
    const inner = match[1];
    const srgb = inner.match(/<a:srgbClr[^>]*val="([0-9A-Fa-f]{6})"/i);
    const sys = inner.match(/<a:sysClr[^>]*lastClr="([0-9A-Fa-f]{6})"/i);
    const hex = srgb?.[1] || sys?.[1];
    if (hex) {
      palette[idx] = `#${hex.toUpperCase()}`;
    }
  });

  return palette;
}

function normalizeZipPath(baseFile: string, relativeTarget: string): string {
  const cleanTarget = relativeTarget.replace(/^\/+/, "");
  if (cleanTarget.startsWith("xl/")) return cleanTarget;
  const baseParts = baseFile.split("/");
  baseParts.pop(); // remove filename
  for (const part of cleanTarget.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join("/");
}

function parseRelsMap(xml: string): Map<string, { type: string; target: string }> {
  const map = new Map<string, { type: string; target: string }>();
  const relRegex = /<Relationship\b([^>]+)\/?\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = relRegex.exec(xml)) !== null) {
    const attrs = m[1];
    const id = attrs.match(/\bId="([^"]+)"/i)?.[1];
    const type = attrs.match(/\bType="([^"]+)"/i)?.[1] || "";
    const target = attrs.match(/\bTarget="([^"]+)"/i)?.[1] || "";
    if (id && target) {
      map.set(id, { type, target });
    }
  }
  return map;
}

function parseChartXml(
  chartXml: string,
  anchorRow: number,
  anchorCol: number,
  themePalette: string[]
): ParsedOoxmlChartRaw | null {
  const schemeColorMap: Record<string, number> = {
    lt1: 0,
    bg1: 0,
    dk1: 1,
    tx1: 1,
    lt2: 2,
    bg2: 2,
    dk2: 3,
    tx2: 3,
    accent1: 4,
    accent2: 5,
    accent3: 6,
    accent4: 7,
    accent5: 8,
    accent6: 9,
  };

  let type: ParsedOoxmlChartRaw["type"] = "column";
  if (/<c:lineChart\b/i.test(chartXml)) type = "line";
  else if (/<c:areaChart\b/i.test(chartXml)) type = "area";
  else if (/<c:(?:pieChart|doughnutChart)\b/i.test(chartXml)) type = "pie";
  else if (/<c:barChart\b/i.test(chartXml)) {
    const dir = chartXml.match(/<c:barDir[^>]*val="([^"]+)"/i)?.[1];
    type = dir === "bar" ? "bar" : "column";
  }

  // Extract chart title from <c:title>...</c:title>
  let title = "Embedded Chart";
  const titleBlock = chartXml.match(/<c:title>([\s\S]*?)<\/c:title>/i)?.[1];
  if (titleBlock) {
    const textPieces: string[] = [];
    const tRegex = /<a:t>([\s\S]*?)<\/a:t>|<c:v>([\s\S]*?)<\/c:v>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(titleBlock)) !== null) {
      const piece = decodeXmlEntities((tm[1] ?? tm[2] ?? "").trim());
      if (piece) textPieces.push(piece);
    }
    if (textPieces.length > 0) title = textPieces.join(" ");
  }

  const series: ParsedChartSeriesRaw[] = [];
  const serRegex = /<c:ser>([\s\S]*?)<\/c:ser>/gi;
  let sm: RegExpExecArray | null;
  let seriesIdx = 0;

  while ((sm = serRegex.exec(chartXml)) !== null) {
    const serBlock = sm[1];
    const txBlock = serBlock.match(/<c:tx>([\s\S]*?)<\/c:tx>/i)?.[1] || "";
    const nameFormula = txBlock.match(/<c:f>([\s\S]*?)<\/c:f>/i)?.[1]?.trim();
    const txLiteral = txBlock.match(/<c:v>([\s\S]*?)<\/c:v>/i)?.[1];
    const name = decodeXmlEntities((txLiteral || `Series ${seriesIdx + 1}`).trim());

    // Series fill/stroke color
    let color: string | undefined;
    const spPr = serBlock.match(/<c:spPr>([\s\S]*?)<\/c:spPr>/i)?.[1] || "";
    const srgbHex = spPr.match(/<a:srgbClr[^>]*val="([0-9A-Fa-f]{6})"/i)?.[1];
    if (srgbHex) {
      color = `#${srgbHex.toUpperCase()}`;
    } else {
      const schemeMatch = spPr.match(/<a:schemeClr[^>]*val="([^"]+)"([^>]*)/i);
      if (schemeMatch) {
        const idx = schemeColorMap[schemeMatch[1]] ?? (4 + (seriesIdx % 6));
        const base = themePalette[idx] || DEFAULT_OFFICE_THEME_PALETTE[idx];
        const lumMod = schemeMatch[2]?.match(/lumMod[^>]*val="(\d+)"/i)?.[1];
        const lumOff = schemeMatch[2]?.match(/lumOff[^>]*val="(\d+)"/i)?.[1];
        if (lumMod && lumOff) {
          color = applyExcelTint(base, parseInt(lumOff, 10) / 100000);
        } else {
          color = base;
        }
      }
    }

    // Categories
    const catBlock = serBlock.match(/<c:cat>([\s\S]*?)<\/c:cat>/i)?.[1] || "";
    const categoriesFormula = catBlock.match(/<c:f>([\s\S]*?)<\/c:f>/i)?.[1]?.trim();
    const categories: string[] = [];
    const catPtRegex = /<c:pt\b[^>]*>\s*<c:v>([\s\S]*?)<\/c:v>\s*<\/c:pt>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = catPtRegex.exec(catBlock)) !== null) {
      categories.push(decodeXmlEntities(cm[1].trim()));
    }

    // Values
    const valBlock = serBlock.match(/<c:val>([\s\S]*?)<\/c:val>/i)?.[1] || "";
    const valuesFormula = valBlock.match(/<c:f>([\s\S]*?)<\/c:f>/i)?.[1]?.trim();
    const values: number[] = [];
    const valPtRegex = /<c:pt\b[^>]*>\s*<c:v>([\s\S]*?)<\/c:v>\s*<\/c:pt>/gi;
    let vm: RegExpExecArray | null;
    while ((vm = valPtRegex.exec(valBlock)) !== null) {
      const num = Number(vm[1].trim());
      values.push(isNaN(num) ? 0 : num);
    }

    if (values.length > 0 || valuesFormula) {
      series.push({
        name,
        nameFormula,
        categoriesFormula,
        valuesFormula,
        categories,
        values,
        color,
      });
    }
    seriesIdx++;
  }

  if (series.length === 0) return null;
  return { title, type, anchorRow, anchorCol, series };
}

/**
 * Extracts Office theme palette plus all embedded charts and images per worksheet name.
 */
export async function extractWorkbookVisualsFromBuffer(
  arrayBuffer: ArrayBuffer
): Promise<ExtractedWorkbookVisuals> {
  const entries = await readXlsxZipEntries(arrayBuffer);
  const themePalette = extractThemeColorsFromZip(entries);
  const chartsBySheetName: Record<string, ParsedOoxmlChartRaw[]> = {};
  const imagesBySheetName: Record<string, ParsedOoxmlImageRaw[]> = {};

  const workbookEntry = entries.get("xl/workbook.xml");
  const workbookRelsEntry = entries.get("xl/_rels/workbook.xml.rels");
  if (!workbookEntry || !workbookRelsEntry) {
    return { themePalette, chartsBySheetName, imagesBySheetName };
  }

  const workbookXml = uint8ToString(workbookEntry);
  const workbookRels = parseRelsMap(uint8ToString(workbookRelsEntry));

  // Map sheet name -> worksheet XML zip path
  const sheetTagRegex = /<sheet\b([^>]+)\/?\s*>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = sheetTagRegex.exec(workbookXml)) !== null) {
    const attrs = sm[1];
    const sheetNameRaw = attrs.match(/\bname="([^"]+)"/i)?.[1];
    const relId =
      attrs.match(/\br:id="([^"]+)"/i)?.[1] ||
      attrs.match(/\bid="([^"]+)"/i)?.[1];
    if (!sheetNameRaw || !relId) continue;

    const sheetName = decodeXmlEntities(sheetNameRaw);
    const wbRel = workbookRels.get(relId);
    if (!wbRel) continue;

    const sheetXmlPath = normalizeZipPath("xl/workbook.xml", wbRel.target);
    const sheetFileName = sheetXmlPath.split("/").pop();
    const sheetRelsPath = `xl/worksheets/_rels/${sheetFileName}.rels`;
    const sheetRelsEntry = entries.get(sheetRelsPath);
    if (!sheetRelsEntry) continue;

    const sheetRels = parseRelsMap(uint8ToString(sheetRelsEntry));
    for (const rel of sheetRels.values()) {
      if (!rel.type.toLowerCase().includes("drawing")) continue;
      const drawingPath = normalizeZipPath(sheetXmlPath, rel.target);
      const drawingEntry = entries.get(drawingPath);
      if (!drawingEntry) continue;

      const drawingXml = uint8ToString(drawingEntry);
      const drawingFileName = drawingPath.split("/").pop();
      const drawingDir = drawingPath.slice(0, drawingPath.lastIndexOf("/"));
      const drawingRelsPath = `${drawingDir}/_rels/${drawingFileName}.rels`;
      const drawingRelsEntry = entries.get(drawingRelsPath);
      const drawingRels = drawingRelsEntry
        ? parseRelsMap(uint8ToString(drawingRelsEntry))
        : new Map<string, { type: string; target: string }>();

      const anchorRegex =
        /<xdr:(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)[^>]*>([\s\S]*?)<\/xdr:(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)>/gi;
      let am: RegExpExecArray | null;
      while ((am = anchorRegex.exec(drawingXml)) !== null) {
        const block = am[1];
        const fromCol = parseInt(
          block.match(/<xdr:from>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>/i)?.[1] || "0",
          10
        );
        const fromRow = parseInt(
          block.match(/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/i)?.[1] || "0",
          10
        );

        // Chart reference
        const chartRelId = block.match(/<c:chart[^>]*r:id="([^"]+)"/i)?.[1];
        if (chartRelId) {
          const chartRel = drawingRels.get(chartRelId);
          if (chartRel) {
            const chartPath = normalizeZipPath(drawingPath, chartRel.target);
            const chartEntry = entries.get(chartPath);
            if (chartEntry) {
              const parsedChart = parseChartXml(
                uint8ToString(chartEntry),
                fromRow,
                fromCol,
                themePalette
              );
              if (parsedChart) {
                chartsBySheetName[sheetName] = chartsBySheetName[sheetName] || [];
                chartsBySheetName[sheetName].push(parsedChart);
              }
            }
          }
        }

        // Embedded image reference
        const picRelId = block.match(/<a:blip[^>]*r:embed="([^"]+)"/i)?.[1];
        if (picRelId) {
          const picRel = drawingRels.get(picRelId);
          if (picRel) {
            const picPath = normalizeZipPath(drawingPath, picRel.target);
            const picEntry = entries.get(picPath);
            if (picEntry) {
              const ext = picPath.split(".").pop()?.toLowerCase() || "png";
              const mime =
                ext === "jpg" || ext === "jpeg"
                  ? "image/jpeg"
                  : ext === "svg"
                  ? "image/svg+xml"
                  : ext === "webp"
                  ? "image/webp"
                  : "image/png";
              const base64 = uint8ToBase64(picEntry);
              imagesBySheetName[sheetName] = imagesBySheetName[sheetName] || [];
              imagesBySheetName[sheetName].push({
                name: picPath.split("/").pop() || "Image",
                dataUrl: `data:${mime};base64,${base64}`,
                anchorRow: fromRow,
                anchorCol: fromCol,
              });
            }
          }
        }
      }
    }
  }

  return { themePalette, chartsBySheetName, imagesBySheetName };
}

/**
 * Formats an ExcelJS border edge `{ style, color }` into CSS border shorthand.
 */
export function resolveExcelBorderEdge(
  edge: { style?: string; color?: ExcelColorInput } | undefined,
  themePalette: string[]
): string | undefined {
  if (!edge || !edge.style || edge.style === "none") return undefined;
  const resolvedColor = resolveExcelColor(edge.color, themePalette) || "#64748B";
  switch (edge.style) {
    case "double":
      return `3px double ${resolvedColor}`;
    case "thick":
      return `3px solid ${resolvedColor}`;
    case "medium":
      return `2px solid ${resolvedColor}`;
    case "dashed":
    case "mediumDashed":
      return `1px dashed ${resolvedColor}`;
    case "dotted":
    case "dashDot":
    case "dashDotDot":
      return `1px dotted ${resolvedColor}`;
    default:
      return `1px solid ${resolvedColor}`;
  }
}

