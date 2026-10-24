import { IAlertSource, RawAnnouncement, CoverageFilter } from "../types.js";

/**
 * Company-Targeted Financial News RSS Adapter:
 * Pulls news exclusively for the company/ticker the research analyst is actively modeling.
 */
export class CompanyNewsRssSource implements IAlertSource {
  name = "CompanyNewsRssSource";

  async fetchAnnouncements(filter?: CoverageFilter): Promise<RawAnnouncement[]> {
    const targetTickers = filter?.tickers || ["RELIANCE"];
    if (targetTickers.length === 0) return [];

    const allAnnouncements: RawAnnouncement[] = [];

    for (const ticker of targetTickers) {
      try {
        const query = encodeURIComponent(`${ticker} India stock SEBI quarterly results`);
        const rssUrl = `https://news.google.com/rss/search?q=${query}&hl=en-IN&gl=IN&ceid=IN:en`;

        const res = await fetch(rssUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; EquiGenAlerts/1.0)" },
          signal: AbortSignal.timeout(8000),
        });

        if (!res.ok) continue;

        const xml = await res.text();
        const items = this.parseRssXml(xml, ticker);
        allAnnouncements.push(...items);
      } catch {
        // Continue to next ticker
      }
    }

    return allAnnouncements;
  }

  private parseRssXml(xml: string, ticker: string): RawAnnouncement[] {
    const results: RawAnnouncement[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match: RegExpExecArray | null;

    while ((match = itemRegex.exec(xml)) !== null) {
      const block = match[1];
      const titleMatch = /<title>(.*?)<\/title>/.exec(block);
      const linkMatch = /<link>(.*?)<\/link>/.exec(block);
      const pubDateMatch = /<pubDate>(.*?)<\/pubDate>/.exec(block);
      const sourceMatch = /<source[^>]*>(.*?)<\/source>/.exec(block);

      const headline = titleMatch ? this.cleanCdata(titleMatch[1]) : "";
      const url = linkMatch ? this.cleanCdata(linkMatch[1]) : "";
      const filingTime = pubDateMatch ? pubDateMatch[1] : new Date().toISOString();
      const source = sourceMatch ? this.cleanCdata(sourceMatch[1]) : "Financial News";

      if (headline) {
        results.push({
          id: `news_${ticker}_${Buffer.from(headline).toString("base64").slice(0, 16)}`,
          exchange: "MEDIA",
          companyName: ticker,
          headline,
          category: `Sector News (${source})`,
          description: `Live media coverage for ${ticker}`,
          attachmentUrl: url,
          filingTime,
        });
      }
    }

    return results.slice(0, 5); // Limit to top 5 most recent per company
  }

  private cleanCdata(str: string): string {
    return str.replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
  }
}
