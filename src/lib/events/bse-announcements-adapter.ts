/**
 * BSE Announcements Adapter — planv1.md (W2-1 Data Foundation)
 *
 * Implements `EventSource` for BSE India's corporate announcements API.
 * Normalizes live filings from BSE, builds direct PDF attachment links,
 * and handles resilient rate-limited HTTP queries with timeout guards.
 */

import type { EventSource, RawExchangeAnnouncement } from "./types";

interface BseRawRow {
  SLNO?: string | number;
  NEWS_SUB?: string;         // Headline
  SCRIP_CD?: string | number; // Scrip code
  SLONGNAME?: string;        // Company name
  CATEGORYNAME?: string;     // Announcement category
  SUBCATNAME?: string;
  NEWS_DT?: string;          // e.g. "2026-10-22T10:15:00" or "22/10/2026 10:15:00"
  ATTACHMENTNAME?: string;   // PDF file name on AttachLive
  MORE?: string;             // Detailed description / body
  [key: string]: unknown;
}

export class BseAnnouncementsAdapter implements EventSource {
  public readonly name = "bse_official_feed";
  public readonly exchange = "BSE" as const;

  private readonly userAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
  private readonly baseUrl = "https://api.bseindia.com/BseIndAPI/api/AnnSubCategoryGetData/w";

  /**
   * Fetches recent announcements published on BSE.
   * If scripCodes is passed, fetches for each scripCode or general feed.
   */
  async fetchRecentAnnouncements(options?: {
    scripCodes?: string[];
    since?: Date;
    limit?: number;
  }): Promise<RawExchangeAnnouncement[]> {
    const { scripCodes, since, limit = 50 } = options || {};

    const toDate = new Date();
    const fromDate = since || new Date(Date.now() - 48 * 60 * 60 * 1000); // default last 48h

    const fromDateStr = this.formatBseDate(fromDate);
    const toDateStr = this.formatBseDate(toDate);

    const codes = scripCodes && scripCodes.length > 0 ? scripCodes : ["-1"]; // -1 = all companies
    const allResults: RawExchangeAnnouncement[] = [];

    for (const code of codes) {
      try {
        const url = `${this.baseUrl}?strCat=-1&strPrevDate=${fromDateStr}&strScrip=${encodeURIComponent(code)}&strSearch=P&strToDate=${toDateStr}&strType=C`;

        const res = await fetch(url, {
          headers: {
            "User-Agent": this.userAgent,
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://www.bseindia.com/",
            "Origin": "https://www.bseindia.com",
          },
          signal: AbortSignal.timeout(12000),
        });

        if (!res.ok) {
          console.warn(`[BSE Adapter] Non-OK response ${res.status} for scrip ${code}`);
          continue;
        }

        const data = await res.json();
        const rows: BseRawRow[] = Array.isArray(data?.Table)
          ? data.Table
          : Array.isArray(data?.announcements)
          ? data.announcements
          : [];

        for (const row of rows) {
          const scripCd = String(row.SCRIP_CD ?? code).trim();
          const headline = String(row.NEWS_SUB ?? "").trim();
          if (!headline) continue;

          const attachName = row.ATTACHMENTNAME ? String(row.ATTACHMENTNAME).trim() : "";
          const attachmentUrl = attachName
            ? `https://www.bseindia.com/xml-data/corpfiling/AttachLive/${attachName}`
            : undefined;

          const parsedDate = this.parseBseTimestamp(row.NEWS_DT);
          const filingTime = parsedDate ? parsedDate.toISOString() : new Date().toISOString();

          const announcement: RawExchangeAnnouncement = {
            id: String(row.SLNO || `${scripCd}-${filingTime}`),
            exchange: "BSE",
            scripCode: scripCd,
            companyName: String(row.SLONGNAME || "").trim(),
            headline,
            category: String(row.CATEGORYNAME || row.SUBCATNAME || "Corporate Announcement").trim(),
            description: row.MORE ? String(row.MORE).trim() : undefined,
            attachmentUrl,
            filingTime,
            raw: row,
          };

          allResults.push(announcement);
          if (allResults.length >= limit) break;
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`[BSE Adapter] Fetch failed for code ${code}: ${errMsg}`);
      }

      if (allResults.length >= limit) break;
    }

    return allResults;
  }

  /**
   * Formats a date into DD/MM/YYYY for the BSE query string.
   */
  private formatBseDate(d: Date): string {
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  }

  /**
   * Safely parses BSE date strings which can be either DD/MM/YYYY HH:mm:ss or ISO strings.
   */
  private parseBseTimestamp(rawDt?: string): Date | null {
    if (!rawDt) return null;
    const str = String(rawDt).trim();

    // Check if ISO format
    const isoParsed = Date.parse(str);
    if (!isNaN(isoParsed) && str.includes("-")) {
      return new Date(isoParsed);
    }

    // BSE typical: "22/10/2026 14:30:15"
    const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (match) {
      const [, day, month, year, hr = "0", min = "0", sec = "0"] = match;
      const d = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hr),
        Number(min),
        Number(sec),
      );
      if (!isNaN(d.getTime())) return d;
    }

    return null;
  }
}
