# EquiGen Legal & Data Rights Memo: Exchange Corporate Filings

**Date:** October 22, 2026  
**Document ID:** MEMO-DATA-01  
**Subject:** Commercial Permissibility, Data Rights & Regulatory Positioning for BSE/NSE Filings and Research Automation  
**Author:** EquiGen Product & Governance Working Group  
**Target Milestone:** W2-3 (planv1.md)

---

## 1. Executive Summary & Commercial Verdict

* **Commercial Verdict:** **GO (with phased data vendor roadmap)**
* **Core Activity:** Automated ingestion, extraction, and synthesis of statutory corporate disclosures (audited results, investor presentations, board outcomes, and material event announcements) to produce **draft** research notes for analyst review.

> **MVP Note:** EquiGen is an early-stage tool, not a certified compliance platform. The findings below reflect our current legal understanding and design intent, not a formal legal opinion.
* **Key Finding:** Ingesting and processing statutory corporate disclosures mandated under **SEBI (Listing Obligations and Disclosure Requirements) Regulations, 2015 ("LODR Regulations")** does not infringe exchange copyright when used to create derived analytical works and compliance-gated research notes. However, direct high-frequency scraping of raw exchange order-book tick data at scale requires a commercial data vendor license before enterprise rollout (Weeks 17–20).

---

## 2. Applicable Regulatory Framework

### 2.1. SEBI (LODR) Regulations, 2015 — Regulation 30 & Regulation 33
* **Mandatory Public Disclosure:** Under Regulation 30 and 33 of SEBI LODR, all listed companies must immediately disseminate material events (financial results, executive changes, auditor resignations, credit rating updates, defaults) to the stock exchanges for **unrestricted public dissemination**.
* **Statutory Nature of Filings:** Exchange announcements are statutory public records submitted by listed entities to ensure market transparency and fair information distribution across all market participants.

### 2.2. SEBI (Research Analysts) Regulations, 2014
* **Analyst Tooling vs. Investment Advisory:** EquiGen is a research drafting tool. It is not registered with SEBI and does not act as an investment advisor or portfolio manager. All model adjustments, target price revisions, and draft note outputs require **human analyst review** before any use. EquiGen does not verify SEBI RA registration numbers with SEBI.

---

## 3. Exchange Terms of Use: Filings vs. Real-Time Market Ticks

| Data Category | Source & Method | Terms & Licensing Assessment | EquiGen Implementation Policy |
| :--- | :--- | :--- | :--- |
| **Statutory Corporate Filings** (Results, PDF attachments, CEO/CFO changes) | BSE & NSE Public Announcements Feed | **Permitted for analysis.** Filings are public documents submitted by issuers for public transparency. Derivative works (research notes, extracted metrics) do not infringe database rights. | Ingested via `BseAnnouncementsAdapter` every 2 minutes with standard headers, client caching, and SHA-256 deduplication. |
| **End-of-Day / Delayed Market Quotes** (CMP, 52W High/Low, Market Cap) | Market Data / Public Quote Feeds | **Permitted.** Delayed / non-tick data used solely as contextual anchors for 3-statement models. | Sourced with clear timestamp provenance citations (`fetchedAt`, `isLiveData`). |
| **Level 1/2/3 Real-Time Streaming Ticks** (Order book, live bids/asks) | Low-latency multicast feeds | **Restricted without Exchange Agreement.** Exchanges license raw tick feeds through formal market data vendor contracts. | **OUT OF SCOPE.** EquiGen explicitly rejects high-frequency quant trading and live order book execution. |

---

## 4. IP and Derivative Works Analysis

1. **Facts vs. Expression:** Financial statements (Balance Sheet, P&L, Cash Flow, Segment Revenue) are objective factual data. Facts and figures are not copyrightable under Indian copyright law (*Eastern Book Company v. D.B. Modak*).
2. **Derivative Works:** EquiGen's deterministic 3-statement engine, variance models, and draft update notes transform raw factual numbers into novel analytical models. These constitute independent derived works owned by the subscribing organization and the analyst.
3. **Traceability & Provenance:** Every extracted number traces directly back to the exchange filing URL and page number (Fail-Closed Provenance). No figures are spoofed or fabricated.

---

## 5. Commercial Licensing Roadmap

To ensure enterprise scalability and eliminate exchange rate-limiting or IP blocks:

* **Phase 1: Pilot & Design Partners (Weeks 1–12):**
  * Direct ingestion via official exchange public announcement endpoints with respectful polling cadence (2–3 minutes interval), exponential backoff, and caching.
  * Fail-closed architecture on network drops.
* **Phase 2: Commercial Launch (Weeks 13–24):**
  * Partner with a SEBI-compliant licensed Indian market data vendor (e.g., Accord Fintech / Ace Equity, Cogencis, or direct BSE Data Licensing) for dedicated low-latency announcement webhooks.
  * Budget provision: ₹1.5L–₹3L/month for authenticated enterprise vendor feed.

---

## 6. Actionable Guidelines for Engineering & Product

1. **Honor Rate Limits:** All exchange pollers must enforce request throttling and identify User-Agent transparently.
2. **Cite Provenance:** Every metric extracted from an exchange filing must maintain its original source URL and exchange publication timestamp.
3. **No Direct Tick Redistribution:** Do not expose raw exchange tick streams over external public APIs without customer authentication and tenant scoping.
4. **Verified vs. Unverified Separation (Rule W3-8):** Corporate filings are marked `verified: true`; external RSS / web news items must strictly remain marked `verified: false` and kept in a separate digest stream.
