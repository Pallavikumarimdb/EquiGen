# ⚡ EquiGen — Autonomous AI Equity Research Analyst

[![Next.js](https://img.shields.io/badge/Next.js-15.5.28-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Autonomous Agents](https://img.shields.io/badge/Architecture-Multi--Agent%20Swarm-emerald?style=flat-square)](./Architecture.md)
[![LLMs](https://img.shields.io/badge/LLMs-Groq%20%7C%20OpenRouter%20%7C%20Ollama%20%7C%20Claude%20%7C%20OpenAI-orange?style=flat-square)](./Architecture.md#llm-multi-provider-architecture--model-hub)
[![Puppeteer](https://img.shields.io/badge/PDF-Puppeteer%20(Headless)-green?style=flat-square)](https://pptr.dev/)
[![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL%2016%20Prisma-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)

**EquiGen** is an enterprise-grade AI Equity Research platform designed for institutional brokerages, research desks, and SEBI-registered analysts. It unites autonomous multi-agent research and deterministic 3-statement financial modeling into a **single workflow run** — scraping live exchange filings (BSE/NSE), ingesting user-attached filings (Annual Reports / DRHPs), running quantitative circular 3-statement models with 160+ live Excel formulas, monitoring real-time sector news feeds, and performing statutory SEBI RA (2014) compliance audits.

---

## 🚀 Key Capabilities

### 1. 🤖 Unified Multi-Agent Swarm (Single Workflow Run)
* **Single Workflow Run Merger**: Unifies what were previously separate operational modes — the Autonomous Multi-Agent Research Swarm (formerly Mode 1) and Integrated 3-Statement Financial Modeling & Document Processing (formerly Mode 2) — into a single cohesive research execution DAG.
* **Natural-Language Research Intent & Optional Filing Attachment**: Launch coverage by entering investment goals (e.g., *"Initiation of coverage on Eternal Limited — 5-year DCF, compare margins vs M&M, fetch Q3 concall guidance."*) and optionally attaching an Annual Report or DRHP PDF directly.
* **Master Planner 6-Milestone DAG**: Breaks research and valuation into 6 ordered execution milestones:
  1. `Fetch Documents & Ingest Filings`: Scrapes audited annual reports, investor presentations, and concalls from BSE/NSE archives, while simultaneously ingesting any user-attached Annual Report or DRHP PDF.
  2. `Extract Financials & Forensics`: Parses revenue, EBITDA, PAT, debt, balance sheets, and cash flow historicals, calculating forensic accounting risk indicators.
  3. `Build Financial Model`: Executes the deterministic 3-statement circular engine ($\Delta = \text{₹0.00}$ balance sheet tie), 5-year forward projections, WACC computation, Bull/Base/Bear scenarios, and compiles 160+ active Excel formulas.
  4. `Peer Benchmark`: Aggregates live Google News RSS, ET Markets feeds, and sector valuation multiples.
  5. `Synthesise`: Assembles the living draft note across 7 institutional sections, uniting qualitative narrative with quantitative financial models.
  6. `Compliance Audit`: Enforces SEBI (Research Analysts) Regulations 2014 disclaimers, checks, and analyst attestation blocks.
* **Human-in-the-Loop Analyst Steering**: Pause, redirect, adjust valuation assumptions (e.g. WACC, growth rates), or skip milestones mid-flight via the **Steering Panel**.
* **Real-Time Telemetry Stream**: Server-Sent Events (SSE) stream tool calls, execution progress, and draft updates live to the UI without page refreshes. Streams are refused unless the run is owned by the requesting tenant.

### 2. 🧠 Multi-Provider LLM Routing & Local Offline Support
* **Cloud Freemium (Default)**: Groq LPU (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-3.2-11b-vision-preview`) and OpenRouter (`openrouter/free`, `meta-llama/llama-3.3-70b-instruct:free`).
* **Local & Air-Gapped (Ollama)**: Run 100% offline and confidential on your own workstation or private GPU server with zero rate limits, zero API keys, and infinite token budgets (`llama3.3`, `qwen2.5:32b`, `deepseek-r1:14b`).
* **Institutional BYOK**: Encrypted Bring-Your-Own-Key support for Anthropic Claude (`claude-3-5-sonnet-20241022`, `claude-3-5-haiku-20241022`) and OpenAI (`gpt-4o`, `gpt-4o-mini`).
* **Pre-Flight Rate & Budget Guard**: Automatic prompt estimation and TPM pre-flight checks prevent HTTP 413 and 429 quota exhaustion; automatically reroutes oversized prompts to 128k context fallback lanes.
* **Non-LLM Valuation Guarantee**: Financial modeling (DCF, 3-Statement circularity, WACC, sensitivity grids) uses deterministic mathematical engines—never hallucinated LLM arithmetic.

### 3. 📊 Dynamic 3-Statement Engine & Live-Formula Excel Export
* **Intrinsic Milestone 3 Execution**: Directly embedded into the single autonomous research run, bridging qualitative filing intelligence with mathematically deterministic valuation models.
* **Circular Financial Mechanics**: P&L directly drives Balance Sheet and Cash Flow with zero balance sheet discrepancy ($\Delta = \text{₹0.00}$). Asserted across every projection year in `tests/unit/financial-modeling/three-statement-engine.test.ts`.
* **Working Capital Cycle Schedule**: Receivables (DSO), Inventory (DIO), and Payables (DPO) schedules dynamically feed Operating Cash Flow and track Cash Conversion Cycle (CCC).
* **Single Valuation Engine**: DCF, the sensitivity grid, and the Monte Carlo simulation all call the *same* 3-statement engine, so the displayed matrix cannot disagree with the headline target price.
* **Fail-Closed Driver Validation**: Invalid drivers (`wacc <= terminalGrowth`, a non-positive or unknown share count, unusable revenue) **throw** rather than returning a placeholder price. An unassessable valuation is reported as such and never as a ₹1 or `Infinity` target.
* **Real WACC**: $\text{Ke} = r_f + \beta \times \text{ERP}$ combined with a rating-graded cost of debt, $\text{WACC} = \text{Ke}\cdot\frac{E}{D+E} + \text{Kd}(1-t)\cdot\frac{D}{D+E}$. Both components are disclosed in the report; $r_f$ is a stated static assumption, not a live G-Sec fetch.
* **Reproducible Stochastic Results**: Monte Carlo uses a seeded PRNG and the seed is persisted on the result, so a valuation can be re-derived exactly.
* **Live Excel Generation (160+ Formulas)**: Generates institutional `.xlsx` workbooks with active calculation formulas (`=SUM()`, `=EBITDA-Capex-ΔWC`, `=PV()`, `=NPV()`) rather than static numeric dumps.

### 4. 📈 Historical Valuation Multiples Bands (±1σ, ±2σ Corridors)
* **Statistical Corridors**: Computes 3Y and 5Y historical P/E and EV/EBITDA trading corridors: Mean ($\mu$), Standard Deviation ($\sigma$), and $\pm 1\sigma, \pm 2\sigma$ bands.
* **Cyclical Regime Detection**: Flags whether the stock is trading at an **Extreme Cyclical Peak (+2σ)** (multiple compression risk) or **Deep Value / Cyclical Trough (-2σ)** (contrarian entry point).
* **Empirical Mean-Reversion Tracking**: Evaluates historical subsequent 12-month returns following extreme corridor touches.

### 5. 🔍 Forensic Accounting & Quality Health Audit
* **Overall Health Score (0-100)**: Quantitative risk classification across earnings quality, solvency, and corporate governance.
* **Explicit Coverage Tracking**: Every metric records what was and was not assessed. **Absence of data is reported as `not_assessed`, never as a passing score** — a company the system has never heard of is *not* scored as low risk.
* **Accrual Indicator (single-factor)**: CFO/PAT conversion and accrual divergence. Reported as a single-factor accrual indicator, explicitly **not** the 8-variable Beneish M-Score; it carries `isBeneishMScore: false` so no consumer can mistake it for one.
* **Altman Z-Score**: Requires **all five** factors disclosed. If any is missing it reports `not_assessed` and names the missing items rather than substituting default values and printing a published zone threshold.
* **Governance Flags**: Promoter pledging percentages, contingent liabilities vs net worth, and auditor opinion. Auditor quality reads **"Not Assessed"** when no report text is available — never a default of "Clean".

### 6. 🏢 Workspace-First Institutional OS & 1-Click IC Memo
* **Persistent Multi-Version Workspace**: Dedicated `CompanyWorkspace` per ticker combining an Interactive Excel Grid, Multi-Statement Diff Review, Immutable Change Log, and Research Notes in a single workspace-first view (`WorkspaceView.tsx`, `WorkbookDiffViewer.tsx`).
* **Compact Scrollable Toolbar & Version Management**: Supports multi-year version histories (`v1`, `v2`, `v3`, ...) with a single-line horizontally scrollable model toolbar, portal-anchored version selector and file menus, pairwise cell diffs, `Values` / `fx` formula toggling, and Accept/Reject supervisory sign-off workflows.
* **Embedded AI Copilot Drawer**: Integrated `WorkspaceCopilotDrawer` grounded across all active report sections, multi-statement sheets, and the 5W audit ledger (`buildReportContextMarkdown`), allowing analysts to inspect cell diffs and apply model driver proposals in 1 click.
* **Reliable 5W Change Log (Who, What, Why, When, Where)**: Every model revision, cell edit, version acceptance/rejection, and filing trigger is cryptographically SHA-256 hash-chained with complete 5W provenance and accessible to both the UI Copilot and external MCP clients.
* **Consolidated Living Report & IC Memo**: Integrates Executive Thesis, 3-Statement DCF Modeler, 5-Year Financials, Forensic Audit, Concall Guidance, and Regulatory Disclosures with SEBI RA (2014) digital sign-off.

### 7. 📄 Publication-Grade PDF Engine
* **A4 Print Layout**: Generates institutional A4 research notes with executive summaries, DCF valuation grids, concall highlights, and SEBI certification blocks.
* **Puppeteer Headless Compilation**: Server-side rendering using Puppeteer with exact print CSS and inline SVG charts.
* **SEBI RA Sign-Off**: Reviewers can review, digitally certify, and stamp reports with their official SEBI registration credentials before publishing.

### 8. 📑 Integrated Document Ingestion & Vision OCR
* **Seamless Pipeline Enrichment**: Analysts can attach raw Annual Report or DRHP `.pdf` filings when launching new research. The document is ingested directly into the `Fetch Documents` milestone as primary context alongside automated BSE/NSE scrapers.
* **Vision & OCR Fallback**: Automatically invokes Groq Vision (`llama-3.2-11b-vision-preview`) for charts/graphics or Tesseract OCR for scanned pages when raw text yields fewer than 100 characters.
* **Math Auditor**: Validates extracted financials for arithmetic impossibilities — negative revenue, EBITDA exceeding revenue, PAT exceeding revenue — and flags a likely **lakhs-vs-crores unit mismatch** when the PAT margin is implausibly high.
* **Self-Correction Retry Loop**: On an audit failure the LangGraph pipeline re-routes back to the extraction node and re-extracts, up to 2 retries.

### 9. ⚡ Standalone `@equigen/critical-alerts-engine` & Multi-Channel Feed
* **Decoupled Standalone Package** (`packages/critical-alerts-engine`): Operates either embedded inside the EquiGen web app or as an independent 24/7 background worker daemon.
* **Analyst-Targeted Coverage Filtering**: Restricts ingestion exclusively to the specific companies and tickers the analyst is actively modeling, eliminating irrelevant market-wide noise.
* **Deterministic Classification Rules**: Instantly flags material disclosures with zero LLM hallucination:
  * 🚨 Statutory auditor resignations & adverse audit opinions
  * 👔 CEO, CFO, MD, and Key Executive appointments / resignations
  * 📉 Credit rating downgrades from CRISIL, ICRA, CARE, India Ratings
  * ⚖️ SEBI / RBI regulatory enforcement actions, penalties & show-cause orders
  * 💼 M&A, demergers, open offers & delisting schemes
  * 🔒 Promoter pledge invocations & major open-market block sales
  * 💰 Capital raises (QIP, rights issues, preferential warrants)
  * 📊 Earnings guidance shifts & IndAS financial results
* **Multi-Channel Pluggable Sinks**: Dispatches notifications via **WhatsApp Bot** (Meta Cloud API / Twilio), **Telegram Bot**, **Web Dashboard (SSE)**, or **Custom Webhooks**.

### 10. 📡 Live Exchange Quotes & Anti-Throttling SWR Cache
* **Direct Official Exchange Hierarchy**: Prioritizes Direct Official NSE India (`nseindia.com/api/quote-equity`) with Akamai-compliant session management, followed by Direct BSE India (`api.bseindia.com`), and Yahoo Finance (`.NS` / `.BO`) fallback with guaranteed 1-day change calculations.
* **Market-Hours In-Memory Cache**: Automatically detects active Indian market trading sessions (09:15–15:30 IST, Mon–Fri). Uses a **30-second fresh TTL** during market hours and a **2-hour fresh TTL** off-market (nights/weekends/holidays), cutting redundant requests by 98%.
* **Request Coalescing (Thundering Herd Protection)**: Concurrent requests for the same ticker await a shared in-flight Promise, guaranteeing only 1 upstream network request is made.
* **Zero Stale Data Guarantee**: All dynamic market cap and pricing metrics initialize strictly to `null` with skeleton loaders until live exchange hydration completes.
* **BYOK Market Data Ready**: Standard canonical quote schema allowing analysts to plug in their own FMP, TwelveData, Zerodha Kite Connect, or Alpha Vantage API keys using encrypted credentials.

### 11. 🧩 Institutional Sum-of-the-Parts (SOTP) Valuation Engine
* **Conglomerate Breakdown**: Specialized valuation for diversified conglomerates (e.g. Reliance Industries, L&T, Tata Sons) breaking down aggregate value across distinct operating divisions (EV/EBITDA, EV/Sales, P/E, or standalone DCF).
* **Holding Company Discount**: Configurable corporate discount (typically 10% to 25%) applied to pre-discount net equity value to reflect capital allocation friction.
* **Consolidated Net Debt Deduction**: Deducts corporate debt to derive the exact Per-Share Equity Fair Value with an interactive breakdown card (`SotpBreakdownCard.tsx`).

### 12. 🎯 Automated Variance Engine & Beat/Miss Provenance
* **Actuals vs Model Forecasts**: Automatically compares extracted quarterly earnings (Revenue, EBITDA, PAT, EPS) directly against the analyst's existing 3-statement model estimates.
* **Mathematical Provenance**: Beat/miss deltas and basis point variances are computed deterministically in code (`/api/variance-forecast`) with traceable links to the specific table cells in the source filing.
* **Variance Card UI**: Provides analysts with visual actual vs consensus comparisons and an instant 1-click trigger to re-run models with updated actuals.

### 13. 🏦 Banking & Financial Sector Valuation Engine
* **Specialized Driver Set**: Dedicated institutional financial-sector valuation model (`BankingValuationEngine`) supporting Net Interest Margin (NIM), Cost of Funds, Credit Costs, GNPA/NNPA ratios, CASA %, Return on Equity (RoE), and Price-to-Book (P/B).
* **Residual Income & P/BV Valuation**: Tailored valuation methodology for Indian banks and NBFCs, failing closed on missing driver disclosures.
* **Working Capital Suppression**: Cleanly suppresses generic non-applicable industrial working capital metrics (DSO, DIO, CCC) from bank research notes.

### 14. 🔄 Living Thesis Ledger, What-If Rerun & Complete Workspace MCP Server
* **Living Thesis Ledger**: Tracks discrete thesis claims (`ThesisClaim`) across research updates, automatically evaluating them as **Intact**, **Drifting**, or **Broken** against new filings and price action.
* **Interactive What-If Scenario Rerun**: Reruns multi-scenario valuations with custom driver deltas (`/api/what-if`), logging every estimate change and rationale into the audit trail.
* **Excel Round-Trip Importer**: Re-imports offline Excel spreadsheets modified by analysts (`/api/excel/import`), validating driver bounds and calculating parameter diffs without data drift.
* **Full-Stack Workspace MCP Server (`/api/mcp`)**: Exposes 17 tools covering EquiGen's deterministic engines, interactive workspace, 5W change log, and full report data to external AI copilots (ChatGPT, Claude Desktop, Cursor) via the Model Context Protocol (MCP) JSON-RPC 2.0 protocol:
  * **Deterministic Modeling & Compliance**: `valuation_engine` (3-statement DCF & Banking P/BV-RoE), `variance_check` (beat/miss bps deltas), `compliance_check` (SEBI RA 2014 regulatory audit).
  * **Multi-Version Workspace Management**: `workspace_list_versions`, `workspace_create_version`, `workspace_accept_version` (SEBI supervisory sign-off), `workspace_reject_version` (rollback to prior baseline), `workspace_get_overview` (360-degree workspace snapshot).
  * **Interactive Spreadsheets & Diffs**: `workspace_read_model` (inspect P&L, Balance Sheet, Cash Flow, DCF Valuation, Assumptions with formulas & citations), `workspace_update_cell` (in-place cell mutation with audit reasons), `workspace_compare_versions` (cell diffs, formulas, target price variance, driver proposals).
  * **5W Governance, Evidence & Report Sections**: `workspace_get_changelog` (immutable SHA-256 hash chains with 5W provenance), `workspace_query_audit_trail` (search/filter 5W change log by ticker, cell, metric, version, or actor), `workspace_get_evidence_pack` (statutory filing excerpts & DRHP quotes), `report_get_data` (complete institutional report sections: summary, financials, valuation, forensic, concall, disclosures, SWOT).
  * **Workspace Environment**: `workspace_list_files` (workspace file tree), `workspace_manage_notes` (read, create, and delete tagged thesis notes).

---

## 🏗️ System Architecture

For in-depth architectural diagrams, subagent specifications, SSE event schemas, and data provenance safeguards, please see:
👉 **[Architecture.md](./Architecture.md)**

---

## ⚡ Quick Start & Installation

### Prerequisites
* **Node.js 20+** and **pnpm 10+** installed globally (`packageManager` is pinned to `pnpm@10.22.0`).
* **PostgreSQL 15 or 16** running locally or via Docker.
* **AI Provider Credentials** (choose any):
  - **Option A (Cloud Freemium)**: A free **Groq API key** from [console.groq.com](https://console.groq.com) and/or an **OpenRouter API key** from [openrouter.ai](https://openrouter.ai).
  - **Option B (100% Free & Local)**: **Ollama** installed locally ([ollama.ai](https://ollama.ai)) — zero API keys required.
  - **Option C (Institutional Paid BYOK)**: An **Anthropic API key** ([console.anthropic.com](https://console.anthropic.com)) and/or **OpenAI API key** ([platform.openai.com](https://platform.openai.com)).

```bash
npm install -g pnpm
```

### Installation Steps

1. **Clone the repository and install dependencies**:
   ```bash
   pnpm install
   ```

2. **Rebuild native PDF canvas bindings**:
   ```bash
   pnpm rebuild @napi-rs/canvas
   ```

3. **Configure Environment Variables**:
   ```bash
   cp .env.example .env
   ```
   The app has **no defaults** for the secrets below — it refuses to start without
   them rather than falling back to a hardcoded key. See [SECURITY.md](./SECURITY.md)
   for full deployment prerequisites.

   ```env
   # ── LLM Provider Keys (Choose Cloud Freemium, Local, or Paid BYOK) ────
   GROQ_API_KEY="gsk_your_groq_api_key"
   OPENROUTER_API_KEY="sk-or-your_openrouter_api_key"
   ANTHROPIC_API_KEY="sk-ant-your_anthropic_api_key"
   OPENAI_API_KEY="sk-your_openai_api_key"

   # Local Ollama URL (optional, defaults to http://localhost:11434/v1)
   # OLLAMA_BASE_URL="http://localhost:11434/v1"

   # ── Database ─────────────────────────────────────────────────────────
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/equigen_db?sslmode=disable"

   # ── Required secrets ────────────────────────────────────────────────
   # HMAC key for session JWTs. At least 32 characters.
   #   openssl rand -base64 48
   JWT_SECRET=""

   # AES-256-GCM key that encrypts every tenant's stored BYOK provider key.
   # Exactly 64 hex characters (32 bytes) — NOT 32 alphanumeric characters.
   #   openssl rand -hex 32
   # Rotating this makes existing ciphertext unreadable; see SECURITY.md.
   ENCRYPTION_KEY=""

   # Optional. Empty disables the credential entirely (local dev only).
   API_SECRET=""

   # Required for headless callers (agent runner, CI, Playwright).
   #   openssl rand -hex 32
   INTERNAL_API_SECRET=""

   # ── App ──────────────────────────────────────────────────────────────
   NEXT_PUBLIC_APP_URL="http://localhost:3000"

   # ── Feature flags (both default OFF) ─────────────────────────────────
   # Grants sandboxed Python execution as the app process. Admin/reviewer only.
   ENABLE_SANDBOX_EXECUTION="false"
   # Anonymous demo login. Always refused in production regardless of this value.
   ENABLE_DEMO_LOGIN="false"
   ```

4. **(Optional) Running Local Offline Inference with Ollama**:
   To run completely free, confidential research on your local GPU without rate limits:
   ```bash
   # 1. Pull your preferred model (e.g. Llama 3.3 70B, Qwen 2.5 32B, or DeepSeek R1 14B)
   ollama pull llama3.3

   # 2. Start the Ollama server
   ollama serve

   # 3. EquiGen will automatically connect to http://localhost:11434/v1 when "ollama" is selected
   ```

5. **Initialize Database & Run Migrations**:
   ```bash
   pnpm exec prisma generate
   pnpm exec prisma db push
   ```

6. **Start Development Server**:
   ```bash
   pnpm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 💻 Developer Commands

| Command | Description |
| :--- | :--- |
| `pnpm run dev` | Starts Next.js development server with hot module reload on port 3000. |
| `pnpm test` / `pnpm test:unit` | Runs the Vitest unit & integration suite (83 files, 687 tests, 100% pass rate). |
| `pnpm test:e2e` | Runs the Playwright end-to-end suite (needs Postgres + a browser). |
| `pnpm typecheck` | Runs `tsc --noEmit`. |
| `pnpm run build` | Builds the production Next.js bundle. |
| `pnpm run start` | Runs the compiled production application. |
| `pnpm run lint` | Runs ESLint over the codebase (0 errors, 0 warnings enforced). |
| `pnpm audit:secrets` | Scans git-tracked files for committed credentials. Also runs first in CI. |
| `pnpm audit:deps` | Dependency audit; fails on high-severity advisories. |
| `pnpm exec prisma studio` | Launches Prisma web GUI to inspect database tables and records. |
| `pnpm exec prisma db push` | Pushes schema changes in `schema.prisma` directly to PostgreSQL. |
| `docker compose up -d db` | Launches a local PostgreSQL 16 container (bound to `127.0.0.1` only). |

---

## 🗺️ API Route Overview

Every route below requires an authenticated tenant session (`requireTenantSession`).
Exceptions are the `/api/auth/*` entry points and `/api/billing/webhook`, which is
authenticated by provider signature rather than a session.

### Planning & execution

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/agent/plan` | `POST`, `GET`, `DELETE` | Decomposes goals into milestones; retrieves a plan (owner-scoped) or lists the caller's plans. |
| `/api/agent/plan/[id]/approve` | `PUT` | Reviewer approval before execution. Requires a reviewer/admin role. |
| `/api/agent/execute` | `POST` | Dispatches the `MasterOrchestrator` to execute the multi-agent DAG. |
| `/api/agent/cancel` | `POST` | Cancels an in-flight plan or extraction job. |
| `/api/agent/steer` | `POST` | Analyst steering (`pause`, `resume`, `redirect`, `cancel`, …). Ownership enforced; `actorId` is taken from the session, never the body. |
| `/api/agent/stream` | `GET` | SSE stream of live trajectory and subagent events. Refused unless the run is owned by the caller. |
| `/api/agent/session` | `GET` | Returns the research session bound to a report or plan. |
| `/api/agent/run-document` | `POST` | Runs the document-fetch milestone. |
| `/api/agent/run-modeling` | `POST` | Runs the DCF / 3-statement milestone. |
| `/api/agent/run-market-intel` | `POST` | Runs peer benchmarking and market data. |
| `/api/agent/run-synthesis` | `POST` | Assembles the draft note and runs the cross-section consistency check. |
| `/api/agent/run-compliance` | `POST` | Runs the SEBI RA (2014) compliance audit. |

### Report authoring & approval

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/agent/chat` | `POST` | Copilot turn against a research session (owner-scoped). |
| `/api/agent/modify` | `POST` | Applies a copilot edit to a draft report. Refused once a report is signed off. |
| `/api/report` | `POST` | Compiles a branded A4 PDF from validated report data. Always renders as `draft`. |
| `/api/approve` | `POST` | SEBI sign-off. The only path that may set `approved`/`published`; reviewer identity and registration number come from the authenticated session. |
| `/api/proposals` | `GET`, `POST`, `PATCH` | Field-correction proposals. Approving one mutates the report body and requires a reviewer/admin role. |
| `/api/reports/assign` | `POST` | Assigns a report to a reviewer **within the same organisation**. |
| `/api/download` | `GET` | Serves the publication-grade PDF, subject to the authenticity gate. |
| `/api/excel/export` | `GET`, `POST` | Generates the live-formula Excel model, subject to the same gate. |
| `/api/upload` | `POST` | Multipart upload (`.pdf` / `.csv` / `.txt`, ≤ 100 MB). The binary is parsed, never written to disk. |

### Data, events & analysis

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/events/stream` | `GET` | SSE stream of real-time BSE/NSE announcements and critical alerts with `Last-Event-ID` replay. |
| `/api/events/[id]/feedback` | `POST` | Records analyst feedback on alert relevance (`relevant` vs `dismissed`). |
| `/api/variance-forecast` | `GET`, `POST` | Computes beat/miss actuals against model forecasts with mathematical provenance. |
| `/api/what-if` | `POST` | Reruns valuations with driver deltas, returning target price diffs and audit logs. |
| `/api/excel/import` | `POST` | Round-trip Excel re-import, validating parameter ranges and calculating diffs. |
| `/api/mcp` | `GET`, `POST` | Model Context Protocol JSON-RPC 2.0 endpoint exposing 17 tools covering deterministic models, SEBI compliance, complete workspace lifecycle (versions, cells, diffs, sign-off/rollback, notes), 5W change log queries, and full report section access to ChatGPT, Claude Desktop, and Cursor. |
| `/api/extract` | `POST` | Submits a document for assisted extraction. |
| `/api/extract/status` | `GET` | Progress and checkpoints of an extraction job (owner-scoped). |
| `/api/extract/batch` | `GET`, `POST` | Submits and monitors a multi-document batch. |
| `/api/extract/resume` | `POST` | Resumes a failed extraction from its checkpoint. |
| `/api/valuation-bands` | `GET` | Historical P/E and EV/EBITDA corridors at ±1σ, ±2σ. |
| `/api/eval` | `GET` | Authenticity evaluation helpers. |
| `/api/eval/run` | `GET` | Full pipeline evaluation for a ticker (tenant-scoped). |
| `/api/sandbox/execute` | `POST` | Sandboxed Python. **Off by default** (`ENABLE_SANDBOX_EXECUTION`), admin/reviewer only, rate-limited. |

### Workspace & settings

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/workspace/[ticker]` | `GET`, `POST` | Fetches/auto-initializes a persistent `CompanyWorkspace` and commits SHA-256 hash-chained `ModelVersion` snapshots. |
| `/api/workspace/[ticker]/proposal` | `POST`, `PATCH` | Submits and approves/rejects AI Copilot or Swarm cell modification proposals (`WorkspaceProposal`). |
| `/api/history` | `GET`, `POST`, `DELETE` | Report list, draft save, delete. Status is **not** writable here. |
| `/api/audit` | `GET` | Immutable audit trail for a report the caller owns. |
| `/api/settings/org` | `GET`, `PATCH` | Organisation profile (admin only for writes). |
| `/api/settings/keys` | `GET`, `POST` | Manages AES-256-GCM encrypted BYOK credentials. Returns only a boolean, never the key. |
| `/api/auth/signin`, `/api/auth/signup`, `/api/auth/signout`, `/api/auth/me` | — | Session lifecycle. Sign-up may only create `analyst`/`reviewer`; `admin` is granted solely to the first user of a new organisation. |
| `/api/auth/demo` | `POST` | Anonymous demo login. **Disabled by default and always refused in production.** |
| `/api/billing/checkout`, `/api/billing/subscription` | `GET`, `POST` | Subscription management. |
| `/api/billing/webhook` | `POST` | Provider-signed webhook (verified by HMAC with a replay window; not session-authenticated). |

---

## 🔒 Security & Data Integrity

EquiGen is a multi-tenant research platform where a wrong number is a compliance
problem, so the guiding rule is **fail closed**: unknown or unverifiable data is
reported as `not_assessed` / `NOT RATED` / `n/a`, never inferred, defaulted, or
rendered as a pass.

* **Tenant isolation** — every route authenticates via `requireTenantSession` and
  authorises via `canAccessTenantRecord`. Firm admins manage their own firm; only the
  `INTERNAL_API_SECRET` platform-operator identity crosses tenants. Ownership is
  proven from the database row, never from a caller-supplied id.
* **Enforced publication gate** — reports are checked for authenticity, cross-section
  consistency, and SEBI compliance before export or approval. A missing or unreadable
  check **blocks** distribution; an override requires a reviewer/admin role plus a
  written justification, and is recorded in the audit trail.
* **Binding verification** — the consistency checker (all sections vs the model),
  the pipeline evaluation, and the compliance audit all gate the final status rather
  than running and being discarded.
* **Single state machine** — `transitionReportStatus` is the only path to
  `approved`/`published`. Sign-off identity and SEBI registration number come from the
  authenticated session, never the request body.
* **No fabricated figures** — the report renderer emits only what the engines
  computed. Missing peers, a missing financial history, an unavailable sensitivity grid
  and an absent reference price each produce an explicit statement, never an estimated
  substitute.

See **[SECURITY.md](./SECURITY.md)** for deployment prerequisites, required secrets and
their rotation, feature flags that default off, and the surfaces that were reviewed
and found clean.

---

## 📄 Regulatory & Compliance Note

EquiGen reports include statutory disclosure sections compliant with the **SEBI (Research Analysts) Regulations, 2014**. Research notes include analyst certifications, standard risk warnings, and conflict-of-interest declarations. The platform provides digital sign-off gating where certified reviewers can review findings and append their official SEBI registration number prior to final PDF publication.

The sign-off identity and registration number are read from the authenticated reviewer's
account, not from the request, so the attestation names the reviewer who actually
performed the review. A report whose authenticity, consistency or compliance checks
cannot be verified is held at `pending_review` and is not distributable.

---

## 📄 License

Proprietary. Developed for EquiGen research systems. All rights reserved.
