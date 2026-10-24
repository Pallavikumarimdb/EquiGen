import { IAlertSource, RawAnnouncement, CoverageFilter } from "../types.js";

/**
 * BSE India Corporate Announcements Adapter:
 * Pulls regulatory corporate announcements directly from BSE India.
 * When `CoverageFilter.bseCodes` or `tickers` are provided, limits requests
 * strictly to those companies being actively modeled by the analyst.
 */
export class BseAnnouncementsSource implements IAlertSource {
  name = "BseAnnouncementsSource";
  private baseUrl: string;

  constructor(baseUrl = "https://api.bseindia.com/BseIndiaAPI/api") {
    this.baseUrl = baseUrl;
  }

  async fetchAnnouncements(filter?: CoverageFilter): Promise<RawAnnouncement[]> {
    try {
      const url = `${this.baseUrl}/AnnGetData/w?strCat=-1&strPrevDate=&strScrip=&strSearch=P&strToDate=&strType=C`;

      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          Referer: "https://www.bseindia.com/corporates/ann.html",
          Accept: "application/json, text/plain, */*",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        return [];
      }

      const json = await res.json();
      const rawList = Array.isArray(json?.Table)
        ? json.Table
        : Array.isArray(json)
        ? json
        : [];

      const targetCodes = filter?.bseCodes?.map((c) => String(c).trim().toUpperCase());
      const targetTickers = filter?.tickers?.map((t) => t.trim().toUpperCase());

      const results: RawAnnouncement[] = [];

      for (const item of rawList) {
        const scripCode = String(item.SCRIP_CD || item.scrip_cd || "").trim();
        const companyName = String(item.SLONGNAME || item.sLongName || item.scrip_name || "").trim();
        const headline = String(item.NEWSSUB || item.news_sub || item.HEADLINE || "").trim();
        const category = String(item.CATEGORYNAME || item.category_name || item.CATEGORY || "").trim();
        const description = String(item.NEWS_DTLS || item.news_dtls || "").trim();
        const pdfFile = item.ATTACHMENTNAME || item.attachmentname;
        const filingTime = item.NEWS_DT || item.news_dt || new Date().toISOString();

        // If the analyst specifies target tickers or BSE codes, filter out all unrelated companies!
        if (targetCodes && targetCodes.length > 0 && !targetCodes.includes(scripCode)) {
          // Check if company name contains any of the target tickers
          const matchesTicker = targetTickers?.some((t) =>
            companyName.toUpperCase().includes(t) || headline.toUpperCase().includes(t)
          );
          if (!matchesTicker) continue;
        }

        const pdfUrl = pdfFile
          ? `https://www.bseindia.com/xml-data/corpfiling/AttachLive/${pdfFile}`
          : undefined;

        results.push({
          id: String(item.NEWSID || item.newsid || `${scripCode}_${Date.now()}`),
          exchange: "BSE",
          scripCode,
          companyName,
          headline,
          category,
          description,
          attachmentUrl: pdfUrl,
          filingTime,
          raw: item,
        });
      }

      return results;
    } catch {
      // Graceful offline fallback
      return [];
    }
  }
}
