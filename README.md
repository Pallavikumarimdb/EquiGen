# ⚡ EquiGen — AI Research Drafting Tool for Equity Analysts

[![Next.js](https://img.shields.io/badge/Next.js-15.5.28-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Status](https://img.shields.io/badge/Status-Early%20MVP-orange?style=flat-square)](./docs/SECURITY_AND_COMPLIANCE.md)
[![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL%2016%20Prisma-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)

> **Early-stage MVP. One-person team.**  
> EquiGen helps equity analysts draft research notes faster by ingesting public BSE/NSE filings and running deterministic financial models. All outputs are **drafts** — analysts are responsible for reviewing, verifying, and complying with their own firm's requirements before any use or distribution.

> ⚠️ **We are not SEBI-registered. We cannot guarantee data integrity, uptime, or regulatory compliance at this stage. Do not use this for actual statutory publications without independent verification.**

---

## 🎯 What It Does

| Traditional Workflow | With EquiGen |
| :--- | :--- |
| Hours spent manually reading 100+ page annual reports | Automated filing ingestion with AI-assisted extraction (requires analyst verification) |
| Error-prone manual Excel models | Deterministic 3-statement engine — arithmetic by code, not LLM |
| Manual draft writing | AI-generated draft note for analyst editing |
| No change history | Local best-effort change log with SHA-256 hashing |

---

## ⚠️ What We Are Not (Yet)

- Not SEBI-registered or certified
- Not SOC2/ISO27001 audited
- Cannot guarantee data integrity or extraction accuracy
- SEBI RA registration numbers entered are stored for display only — not verified with SEBI
- Audit trail is best-effort application-level logging, not a court-admissible compliance record
- No formal legal review of regulatory compliance claims
- One-person team — expect rough edges

**All research outputs are drafts. The analyst is responsible for review, verification, and compliance.**

---

## 🚀 Core Capabilities

### 1. 🤖 Analyst-in-the-Loop Orchestration Swarm
* **Single Workflow Run**: Initiates coverage from investment goals (e.g., *"Initiate on Reliance Industries — 5-year DCF, compare margins vs peers, extract Q3 concall guidance."*) with optional Annual Report / DRHP PDF attachments.
* **Master 6-Milestone DAG**: Sequentially executes `Fetch Documents & Ingest Filings` ➔ `Extract Financials & Forensics` ➔ `Build 3-Statement Model` ➔ `Peer Benchmark` ➔ `Synthesise Living Draft` ➔ `SEBI Compliance Audit`.
* **Durable Checkpointing & Recovery**: Each milestone persists a `SubagentRun` checkpoint in the database. Refreshing the browser mid-run reconnects to the live stream and picks up from the current step; stopped, paused, or crashed runs remain in Coverage Universe history and can be **Resumed from Checkpoint** or **Replayed from Start**.
* **Analyst Steering Controls**: Stop, pause, resume, replay, or redirect milestones mid-flight.
* **Tenant-Scoped SSE Telemetry**: Real-time event streams (`/api/agent/stream`) refuse connections unless the requester owns the organization tenant.

> 📐 For a deep dive into the system design, monorepo packages, and durability model, see [Architecture.md](./Architecture.md).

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
3. **Pluggable BYOK (Bring-Your-Own-Key) Registry (`src/lib/byok/providers.ts`)**: Organizations and desktop users configure their own LLM and Financial Data Provider credentials via **Settings & API Keys** without code changes:
   - **Supported Enterprise & Data Providers**: Bloomberg B-PIPE, Refinitiv Eikon / Datastream, BSE Data Direct, NSE Real-Time Feed, Cogencis, Zerodha Kite Connect, TwelveData, Financial Modeling Prep (FMP), and extensible custom provider definitions.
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
* **Node.js 22+** (`engines.node >= 22.0.0`) and **pnpm 10+** (`packageManager` is pinned to `pnpm@10.22.0`).
* **PostgreSQL 15 or 16** running locally or via Docker (for web/cloud mode; Desktop mode uses embedded `PGlite`).
* **LLM Provider** (Groq, OpenRouter, Anthropic, OpenAI, Gemini, or local Ollama).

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
   # Direct unpooled URL for Prisma migrations & backups (optional if not using a pooler)
   # DIRECT_URL="postgresql://postgres:postgres@localhost:5432/equigen_db?sslmode=disable"

   # ── Cryptographic Secrets ─────────────────────────────────────────────
   # HMAC key for session JWTs (at least 32 chars)
   JWT_SECRET="generate-with-openssl-rand-base64-48"

   # AES-256-GCM key for encrypted tenant BYOK credentials (exactly 64 hex characters)
   ENCRYPTION_KEY="generate-with-openssl-rand-hex-32"

   # Required for internal worker / headless calls
   INTERNAL_API_SECRET="generate-with-openssl-rand-hex-32"

   # ── App URL & Desktop Release Links ───────────────────────────────────
   NEXT_PUBLIC_APP_URL="http://localhost:3000"
   # Optional overrides for landing page desktop installer download URLs
   # NEXT_PUBLIC_DESKTOP_WIN_URL=""
   # NEXT_PUBLIC_DESKTOP_MAC_URL=""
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

## 🖥️ Local Desktop App (Electron + PGlite)

EquiGen also ships as a standalone local desktop application for **Windows** and **macOS** with the exact same workspace UI, an embedded local PostgreSQL engine (`PGlite`), and local `.xlsx` file Create / Open / Save support.

- **Strict BYOK Policy**: Desktop installers contain **zero** `.env` files or pre-configured API keys. Users bring and configure their own LLM keys (Groq, OpenAI, Anthropic, Gemini, OpenRouter, or local Ollama) and optional Financial Dataset keys in **Settings & API Keys**.
- **Local-First Persistence & Update Banner**: All financial models, research notes, audit trails, and encrypted BYOK credentials stay on the user's machine in `PGlite`, while an in-app update banner notifies users when a newer GitHub Release is published.
- **Direct Installer Downloads**: The web landing page serves direct downloads via `/api/download/desktop` (backed by GitHub Releases or `NEXT_PUBLIC_DESKTOP_WIN_URL` / `NEXT_PUBLIC_DESKTOP_MAC_URL`).

### Run Desktop in Development
```bash
# First time only (to approve Electron's native binary download):
pnpm approve-builds   # select electron

# Start Next.js (desktop mode) + Electron in one command:
pnpm desktop:start
```

### Build & Release Installers
1. **Build & bundle locally**:
   ```bash
   # Windows (PowerShell)
   $env:NEXT_PUBLIC_EQUIGEN_RUNTIME="desktop"
   pnpm run build
   pnpm desktop:bundle
   pnpm desktop:win      # -> desktop/release/EquiGen-Setup-<version>-x64.exe
   ```
   ```bash
   # macOS
   NEXT_PUBLIC_EQUIGEN_RUNTIME=desktop pnpm run build
   pnpm desktop:bundle
   pnpm desktop:mac      # -> desktop/release/EquiGen-<version>-arm64.dmg & x64.dmg
   ```
2. **Automated GitHub Releases**: Pushing a tag like `v0.1.0` (or triggering **Actions → Release Desktop App**) automatically builds both Windows and macOS installers and publishes them to GitHub Releases.
3. **Landing Page Download Links**: Set `NEXT_PUBLIC_DESKTOP_WIN_URL` and `NEXT_PUBLIC_DESKTOP_MAC_URL` in your web deployment to point the landing page download cards directly to your `.exe` and `.dmg` assets (defaults to the repository's latest GitHub Release).

---

## 💻 Developer Commands

| Command | Description |
| :--- | :--- |
| `pnpm run dev` | Starts Next.js development server with hot module reload on port 3000. |
| `pnpm desktop:start` | Starts Next.js in local desktop mode and launches the Electron shell. |
| `pnpm desktop:bundle` | Packages the built Next.js app into `desktop/app-bundle` (strips all `.env*` files). |
| `pnpm desktop:win` | Packages the Windows NSIS `.exe` installer via `electron-builder`. |
| `pnpm desktop:mac` | Packages the macOS universal `.dmg` installers via `electron-builder`. |
| `pnpm test:unit` | Runs the Vitest unit & integration test suite. |
| `pnpm test:e2e` | Runs Playwright end-to-end tests across all browser workflows. |
| `pnpm typecheck` | Runs TypeScript type checking (`tsc --noEmit`). |
| `pnpm run build` | Compiles optimized Next.js production build. |
| `pnpm run lint` | Runs ESLint verification (0 errors enforced). |
| `pnpm audit:secrets` | Scans git-tracked files for committed credentials. |
| `pnpm audit:deps` | Audits dependencies for security vulnerabilities. |
| `pnpm exec prisma studio` | Opens Prisma web GUI to inspect database records. |
| `pnpm db:migrate:status` | Checks Prisma migration status against the database. |
| `pnpm db:migrate:deploy` | Applies pending Prisma migrations in production/CI. |
| `pnpm db:backup` | Creates an encrypted logical PostgreSQL backup (`docs/DATABASE_MIGRATIONS_AND_BACKUP.md`). |
| `pnpm db:restore` | Verifies and restores a logical backup (`--dry-run`, `--mode upsert`, `--mode replace`). |

---

## 🗺️ API Route Summary

| Endpoint Group | Key Routes | Functionality |
| :--- | :--- | :--- |
| **Agent Execution** | `/api/agent/plan`, `/api/agent/execute`, `/api/agent/cancel`, `/api/agent/steer`, `/api/agent/stream` | Full-lifecycle DAG execution, checkpointed `resume`/`restart`, cancel-safe stop, and SSE telemetry. |
| **Subagent Workers** | `/api/agent/run-document`, `/api/agent/run-modeling`, `/api/agent/run-market-intel`, `/api/agent/run-synthesis`, `/api/agent/run-compliance` | Milestone-specific subagent worker endpoints. |
| **Workspace & Models**| `/api/workspace/[ticker]`, `/api/workspace/[ticker]/proposal`, `/api/excel/export`, `/api/excel/import` | Multi-version workspace, cell proposals, and live-formula Excel generation. |
| **Analyst Sign-Off** | `/api/approve`, `/api/proposals`, `/api/audit`, `/api/report` | Analyst registration number field, audit trail retrieval. RA number is stored for display — not verified with SEBI. |
| **MCP Server** | `/api/mcp` | 17-tool Model Context Protocol server for external AI copilots. |
| **Events & Alerts** | `/api/events/stream`, `/api/variance-forecast`, `/api/what-if` | Real-time exchange announcements and automated quarterly variance tracking. |

---

## ⚖️ Disclaimers

### Research Tool — Not Investment Advice
**EquiGen is an early-stage research drafting tool, not a registered Investment Adviser (IA) or portfolio management service.**  
All outputs (demos, sandboxes, sample reports, target prices) are provided **strictly for illustrative and workflow evaluation purposes**. Nothing constitutes investment advice, financial promotion, or a solicitation to buy or sell securities. All outputs require analyst review before any use or distribution.

### MVP Limitations
This is an early MVP operated by a one-person team. We cannot guarantee data integrity, extraction accuracy, uptime, or regulatory compliance. Do not rely on this for statutory publications or formal compliance processes without independent verification.

### Intellectual Property
All software is 100% owned by the operating entity. All contributors have executed PIIAs.

---

## 📄 License

Proprietary. Developed for EquiGen research systems. All rights reserved.
