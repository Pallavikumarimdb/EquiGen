# ⚡ EquiGen — Analyst-in-the-Loop Institutional Research Copilot

[![Next.js](https://img.shields.io/badge/Next.js-15.5.28-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Regulatory Standard](https://img.shields.io/badge/SEBI%20RA%202014-Reg%2019%20%7C%2020%20%7C%2024(7)-emerald?style=flat-square)](./docs/SECURITY_AND_COMPLIANCE.md)
[![Audit Provenance](https://img.shields.io/badge/Audit%20Trail-SHA--256%20Hash--Chained-blue?style=flat-square)](./docs/SECURITY_AND_COMPLIANCE.md#5-cryptographic-provenance--the-5w-change-log)
[![Mathematical Integrity](https://img.shields.io/badge/Financial%20Model-Δ%20%3D%20₹0.00%20Deterministic-orange?style=flat-square)](./Architecture.md)
[![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL%2016%20Prisma-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)

> **The Single Enterprise Wedge:**  
> **A publication-ready first-draft initiation note with a dynamically tied-out 3-statement model and SEBI compliance check in hours instead of days.**  
> *Engineered specifically for Institutional Equity Research Desks, Mid-Market Brokerages, and SEBI-Registered Research Analyst (RA) Firms.*

---

## 🎯 The Single Painful Problem & Our Wedge

| Traditional Initiation Workflow | With EquiGen Institutional Copilot |
| :--- | :--- |
| **72+ Hours (3 to 5 Full Analyst Days)** spent manually digging through 100+ page annual reports and concall transcripts. | **Under 2 Hours** to parse statutory filings, synthesize qualitative thesis blocks, and structure initial coverage. |
| **Fragile, Error-Prone Excel Grids**: Junior analysts spend days hunting for broken `#REF!`, circularity crashes, and balance sheet mismatches. | **Guaranteed $\Delta = \text{₹0.00}$ Tie-Out**: Purely deterministic 3-statement engine generating 160+ live Excel formulas with zero arithmetic drift. |
| **Compliance Liability Nightmare**: Compliance officers struggle to verify disclosures, AI tool usage, and provenance across offline drafts. | **Built-in SEBI Governance**: Mandatory Regulation 19/20 conflict checks, Regulation 24(7) AI disclosures, and SHA-256 hash-chained audit trails. |
| **Autonomous Black-Box Risk**: Compliance teams reject automated AI because liability cannot be deflected to external software. | **Strict Analyst-in-the-Loop Architecture**: The licensed analyst steers, validates, and digitally signs off. Full human supervisory control. |

---

## ⚖️ Why Compliance Officers Choose EquiGen

### Answering the Gatekeeper's Question: *"Who Is Liable If The Output Is Wrong?"*

Under **SEBI (Research Analysts) Regulations, 2014 (Regulation 24(7))** and updated SEBI Master Circulars, a registered Research Analyst or Research Entity utilizing AI tools remains **strictly and solely responsible** for the integrity, confidentiality, and accuracy of research services. **Deflecting blame to third-party AI software or LLMs is legally prohibited.**

EquiGen was engineered from day one to turn compliance from a deal-blocker into your primary sales advantage:

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                EQUIGEN COMPLIANCE & GOVERNANCE PILLARS                                 │
├──────────────────────────┬──────────────────────────┬──────────────────────────┬───────────────────────┤
│ 1. Zero Hallucinated Math│ 2. Human Sign-Off Gating │ 3. Immutable Provenance  │ 4. Emergency Kill     │
│ Deterministic TypeScript │ Reports cannot publish   │ Every edit is recorded in│ Instant stop controls │
│ & Python valuation logic.│ without certified SEBI   │ a SHA-256 hash-chained   │ (/api/agent/cancel)   │
│ Balance sheets balance to│ registration credentials │ 5W audit ledger (Who,    │ immediately abort     │
│ exactly Δ = ₹0.00. No    │ & supervisory analyst    │ What, Why, When, Where)  │ errant runs without   │
│ LLM financial arithmetic.│ digital signature.       │ with zero data tampering.│ state corruption.     │
└──────────────────────────┴──────────────────────────┴──────────────────────────┴───────────────────────┘
```

1. **Deterministic Financial Math Guarantee**: Financial modeling (3-statement circularity, working capital schedules, DCF, WACC, sensitivity grids) uses pure mathematical engines—never generative LLM guesses. If an input is invalid, the engine fails closed with an explicit error rather than inventing a number.
2. **Mandatory Analyst Sign-Off Gating**: The system physically refuses to publish or export an unverified report as final. Every note requires certified reviewer authentication, SEBI registration number stamping, and attestation under Regulation 19/20.
3. **Automated SEBI Regulation 24(7) AI-Use Disclosure**: Every generated report automatically generates an institutional disclosure annexure detailing the exact scope of AI assistance, non-LLM model status, and the human analyst's validation credentials.
4. **Emergency Risk Kill Switch**: In compliance with SEBI AI/ML operational risk mandates, designated personnel can halt execution at any time via instant cancel endpoints (`/api/agent/cancel`).

👉 **Read our 2-Page Institutional Diligence Pack:** **[docs/SECURITY_AND_COMPLIANCE.md](./docs/SECURITY_AND_COMPLIANCE.md)**

---

## 🚀 Core Capabilities

### 1. 🤖 Analyst-in-the-Loop Orchestration Swarm
* **Single Workflow Run**: Initiates coverage from investment goals (e.g., *"Initiate on Reliance Industries — 5-year DCF, compare margins vs peers, extract Q3 concall guidance."*) with optional Annual Report / DRHP PDF attachments.
* **Master 6-Milestone DAG**: Sequentially executes `Fetch Documents & Ingest Filings` ➔ `Extract Financials & Forensics` ➔ `Build 3-Statement Model` ➔ `Peer Benchmark` ➔ `Synthesise Living Draft` ➔ `SEBI Compliance Audit`.
* **Analyst Steering Controls**: Pause, redirect, fine-tune WACC / growth assumptions, or skip milestones mid-flight.
* **Tenant-Scoped SSE Telemetry**: Real-time event streams refuse connections unless the requester owns the organization tenant.

### 2. 📊 Deterministic 3-Statement Engine & Live-Formula Excel Export
* **Circular Financial Mechanics**: P&L directly drives Balance Sheet and Cash Flow with zero balance sheet discrepancy ($\Delta = \text{₹0.00}$) asserted across every projection year.
* **Working Capital Cycle Schedule**: Receivables (DSO), Inventory (DIO), and Payables (DPO) dynamically feed Operating Cash Flow and track Cash Conversion Cycle (CCC).
* **Single Valuation Engine**: The DCF, sensitivity grid, and Monte Carlo simulation call the identical 3-statement engine, guaranteeing the matrix cannot disagree with the headline target price.
* **Live Excel Generation (160+ Formulas)**: Generates institutional `.xlsx` workbooks with active calculation formulas (`=SUM()`, `=EBITDA-Capex-ΔWC`, `=PV()`, `=NPV()`) rather than static numeric dumps.

### 3. 🏢 Workspace-First Institutional OS & Living 5W Change Log
* **Company Workspace per Ticker**: Interactive Excel Grid, Multi-Statement Diff Review, and Immutable Change Log in a unified workspace view (`WorkspaceView.tsx`).
* **Cryptographic 5W Audit Ledger**: Every model revision, cell edit, and version sign-off is cryptographically SHA-256 hash-chained with complete 5W provenance (Who, What, Why, When, Where).
* **Embedded AI Copilot Drawer**: Grounded across all active report sections, multi-statement sheets, and audit ledgers, allowing analysts to inspect cell diffs and apply driver proposals in 1 click.
* **Full-Stack Workspace MCP Server (`/api/mcp`)**: Exposes 17 tools covering deterministic modeling, SEBI compliance, workspace version lifecycles, and 5W audit trails to external AI copilots (Claude Desktop, Cursor, ChatGPT).

### 4. 🔍 Forensic Accounting & Quality Health Audit
* **Quantitative Health Score (0-100)**: Assesses earnings quality, solvency, and corporate governance.
* **Fail-Closed Coverage Tracking**: Missing data is reported strictly as `not_assessed`, never as a passing score.
* **Altman Z-Score & Accrual Indicators**: Factor completeness is enforced; missing values report the specific missing items rather than inventing defaults.
* **Governance Tracking**: Promoter pledging percentages, contingent liabilities vs net worth, and auditor opinions (defaults to "Not Assessed" when filing text is unavailable).

### 5. 📑 Document Ingestion & Vision OCR
* **BSE/NSE Filing Ingestion**: Automatically pulls statutory audited annual reports, investor presentations, and concalls, enriched by user-attached filings.
* **Vision & OCR Fallback**: Invokes multi-modal vision (`llama-3.2-11b-vision-preview`) for charts/graphics or Tesseract OCR for scanned pages.
* **Math Auditor & Self-Correction**: Checks extracted figures for arithmetic impossibilities and lakhs-vs-crores mismatches, with automated self-correction retry loops.

### 6. ⚡ Standalone Critical Alerts Engine (`@equigen/critical-alerts-engine`)
* **Coverage-Filtered Ingestion**: Restricts alerts strictly to tickers the analyst actively covers.
* **Deterministic Rules (Zero Hallucination)**: Flags auditor resignations, executive departures, rating downgrades (CRISIL, ICRA, CARE), regulatory enforcement orders, M&A, and promoter pledge invocations.
* **Multi-Channel Pluggable Sinks**: Dispatches notifications via Webhook, SSE, WhatsApp, or Telegram.

---

## 📡 Market Data Architecture: Enterprise BYOK & Licensed Feeds

Commercial brokerages have strict vendor licensing agreements. EquiGen clearly bifurcates public statutory disclosures from market data:

1. **Statutory Corporate Filings (Public LODR Mandate)**: Audited results, concalls, and corporate announcements filed under SEBI LODR Regulations 30 & 33 are statutory public documents processed into analytical derivative works under Indian copyright law (*Eastern Book Company v. D.B. Modak*).
2. **Delayed & Contextual Quotes**: Fallback delayed quote feeds for reference pricing and valuation band context.
3. **Institutional BYOK (Bring-Your-Own-Key) Gateway**: Brokerages connect their existing enterprise market data licenses directly via an encrypted key vault:
   - **Supported Enterprise Vendors**: Bloomberg B-PIPE, Refinitiv Eikon / Datastream, BSE Data Direct, NSE Real-Time Feed, Cogencis, Zerodha Kite Connect, TwelveData, Financial Modeling Prep (FMP).
   - **Zero Vendor Lock-in**: All API credentials are encrypted with tenant-specific AES-256-GCM keys.

---

## 🧠 Multi-Provider Model Hub (Updated 2026 Fleet)

EquiGen supports cloud, private BYOK, and completely air-gapped on-premise LLMs:

| Tier | Provider | Recommended Model IDs | Primary Role & Allocation | Context Profile |
| :--- | :--- | :--- | :--- | :--- |
| **Cloud Freemium** | **Groq LPU** | `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `llama-3.2-11b-vision-preview` | Synthesis, Master Planning, Vision OCR on annual report tables | High-speed inference |
| **Cloud Freemium** | **OpenRouter** | `meta-llama/llama-3.3-70b-instruct:free`, `openrouter/free` | Copilot conversational turns & 128k context fallback | Large prompt headroom |
| **Local / Air-Gapped** | **Ollama / vLLM** | `deepseek-r1:14b/70b`, `qwen2.5:32b/72b`, `llama3.3:70b` | **100% Confidential On-Premises Execution**. Zero data leaves your VPC; infinite token budget. | Hardware dependent |
| **Enterprise BYOK** | **Anthropic** | `claude-3-7-sonnet`, `claude-3-5-sonnet-latest`, `claude-3-5-haiku-latest` | Complex multi-segment equity breakdown & publication-grade prose | 200k context window |
| **Enterprise BYOK** | **OpenAI** | `gpt-4.5`, `gpt-4o`, `o3-mini`, `gpt-4o-mini` | High-throughput structured JSON synthesis & corporate audit | Deterministic outputs |
| **Enterprise BYOK** | **Google Gemini** | `gemini-2.5-pro`, `gemini-2.0-flash` | Ultra-long annual report and DRHP context ingestion | 1M+ token context |

---

## ⚡ Quick Start & Installation

### Prerequisites
* **Node.js 20+** and **pnpm 10+** (`packageManager` is pinned to `pnpm@10.22.0`).
* **PostgreSQL 15 or 16** running locally or via Docker.
* **LLM Provider** (Groq, Anthropic, OpenAI, or local Ollama).

```bash
npm install -g pnpm
```

### Installation Steps

1. **Clone repository and install dependencies**:
   ```bash
   pnpm install
   pnpm rebuild @napi-rs/canvas
   ```

2. **Configure Environment Variables**:
   ```bash
   cp .env.example .env
   ```

   ```env
   # ── LLM Provider Keys (Choose Cloud, Local Ollama, or Enterprise BYOK) ─
   GROQ_API_KEY="gsk_your_groq_api_key"
   OPENROUTER_API_KEY="sk-or-your_openrouter_api_key"
   ANTHROPIC_API_KEY="sk-ant-your_anthropic_api_key"
   OPENAI_API_KEY="sk-your_openai_api_key"

   # Local Ollama URL (optional, defaults to http://localhost:11434/v1)
   # OLLAMA_BASE_URL="http://localhost:11434/v1"

   # ── Database ──────────────────────────────────────────────────────────
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/equigen_db?sslmode=disable"

   # ── Cryptographic Secrets ─────────────────────────────────────────────
   # HMAC key for session JWTs (at least 32 chars)
   JWT_SECRET="generate-with-openssl-rand-base64-48"

   # AES-256-GCM key for encrypted tenant BYOK credentials (exactly 64 hex characters)
   ENCRYPTION_KEY="generate-with-openssl-rand-hex-32"

   # Required for internal worker / headless calls
   INTERNAL_API_SECRET="generate-with-openssl-rand-hex-32"

   # ── App URL ───────────────────────────────────────────────────────────
   NEXT_PUBLIC_APP_URL="http://localhost:3000"
   ```

3. **Initialize Database**:
   ```bash
   pnpm exec prisma generate
   pnpm exec prisma db push
   ```

4. **Start Development Server**:
   ```bash
   pnpm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 💻 Developer Commands

| Command | Description |
| :--- | :--- |
| `pnpm run dev` | Starts Next.js development server with hot module reload on port 3000. |
| `pnpm test:unit` | Runs Vitest unit & integration suite (94 files, 729 tests, 100% pass rate). |
| `pnpm test:e2e` | Runs Playwright end-to-end tests across all browser workflows. |
| `pnpm typecheck` | Runs TypeScript type checking (`tsc --noEmit`). |
| `pnpm run build` | Compiles optimized Next.js production build. |
| `pnpm run lint` | Runs ESLint verification (0 errors enforced). |
| `pnpm audit:secrets` | Scans git-tracked files for committed credentials. |
| `pnpm audit:deps` | Audits dependencies for security vulnerabilities. |
| `pnpm exec prisma studio` | Opens Prisma web GUI to inspect database records. |

---

## 🗺️ API Route Summary

| Endpoint Group | Key Routes | Functionality |
| :--- | :--- | :--- |
| **Agent Execution** | `/api/agent/plan`, `/api/agent/execute`, `/api/agent/cancel`, `/api/agent/steer`, `/api/agent/stream` | Full-lifecycle DAG execution, cancel-safe kill switch, and analyst steering. |
| **Subagent Workers** | `/api/agent/run-document`, `/api/agent/run-modeling`, `/api/agent/run-market-intel`, `/api/agent/run-synthesis`, `/api/agent/run-compliance` | Milestone-specific subagent worker endpoints. |
| **Workspace & Models**| `/api/workspace/[ticker]`, `/api/workspace/[ticker]/proposal`, `/api/excel/export`, `/api/excel/import` | Multi-version workspace, cell proposals, and live-formula Excel generation. |
| **SEBI Sign-Off** | `/api/approve`, `/api/proposals`, `/api/audit`, `/api/report` | Mandatory SEBI RA credential verification and immutable audit trail retrieval. |
| **MCP Server** | `/api/mcp` | 17-tool Model Context Protocol server for external AI copilots. |
| **Events & Alerts** | `/api/events/stream`, `/api/variance-forecast`, `/api/what-if` | Real-time exchange announcements and automated quarterly variance tracking. |

---

## ⚖️ Public Demos, Legal Entity & Statutory Disclaimers

### 1. Illustrative Demonstration & Non-Advisory Notice
**EquiGen is an institutional software workflow automation platform, not a registered Investment Adviser (IA) or portfolio management service.**  
All publicly accessible demonstrations, interactive sandboxes, sample reports, and target prices are provided **strictly for illustrative, educational, and workflow evaluation purposes**. Nothing within public demos constitutes investment advice, financial promotion, or a solicitation to buy or sell securities under SEBI regulations. Formal research outputs require deployment within a licensed brokerage tenant and certified supervisory sign-off by a registered Research Analyst.

### 2. Corporate Entity & Clean Intellectual Property (IP)
All software architectures, deterministic financial modeling engines, user interface components, and proprietary algorithms are 100% owned by the operating corporate entity. All founders, employees, and contributors have executed binding Proprietary Information and Inventions Agreements (PIIA) assigning all worldwide intellectual property rights to the company with clean title and zero third-party claims.

---

## 📄 License

Proprietary. Developed for EquiGen research systems. All rights reserved.
