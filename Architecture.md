# 🏗️ EquiGen System Architecture & Technical Specifications

This document details the architectural layout, unified multi-agent research workflow, integrated 3-statement financial modeling engine, data integrity safeguards, real-time SSE telemetry, and publication engine inside EquiGen.

---

## 🏛️ High-Level System Architecture

EquiGen operates as an enterprise-grade AI equity research platform featuring a **Unified Workflow Engine** that merges autonomous multi-agent research with deterministic 3-statement financial modeling into a **single workflow run**:

1. **Unified Autonomous Research & Valuation Run** (`/api/agent/*`): An end-to-end multi-agent execution pipeline governed by the `MasterOrchestrator`. It merges what were previously two separate workflows — the **Autonomous Multi-Agent Research Swarm (Mode 1)** and the **Integrated 3-Statement Engine & Live-Formula Excel Modeler (Mode 2)** — into a single unified execution DAG. The pipeline decomposes research intents, ingests corporate filings (BSE/NSE scrapers + optional user-uploaded Annual Report/DRHP PDFs), extracts audited financial statements, deterministically computes circular 3-statement models, conducts peer benchmarking and statutory SEBI compliance checks, compiles 160+ live Excel formulas, and synthesizes publication-grade research notes.
2. **Interactive Analyst Workspace & Copilot** (`/api/agent/chat`, `/api/valuation-bands`, `/api/excel`, `/api/download`): A unified presentation layer pairing an interactive 3-statement DCF scenario modeler, historical valuation multiples bands (±1σ, ±2σ), forensic accounting scorecards, and a real-time conversational AI copilot grounded in the authoritative report data.

```mermaid
graph TB
    subgraph ClientLayer ["Client Presentation Layer (Next.js 15 App Router)"]
        UI[Unified Institutional Report Workspace]
        SM[Scenario Modeler - 3-Statement DCF]
        VB[Valuation Bands Chart - ±1σ, ±2σ Corridors]
        FC[Forensic Audit & Quality Health Card]
        SP[Steering Panel & Trajectory Feed]
        CP[Interactive AI Research Copilot]
    end

    subgraph APILayer ["API Routing & Orchestration Boundary"]
        PlanAPI["POST /api/agent/plan (Goal + Uploaded PDF)"]
        ExecAPI["POST /api/agent/execute"]
        StreamAPI["GET /api/agent/stream (SSE)"]
        ValuationBandsAPI["GET /api/valuation-bands"]
        DownloadAPI["GET /api/download"]
        ExcelAPI["GET /api/excel"]
    end

    subgraph UnifiedRun ["Unified Workflow Pipeline (Single Execution Run)"]
        subgraph SwarmLayer ["Autonomous Agent Swarm (MasterOrchestrator)"]
            MPA[MasterPlannerAgent - Milestone DAG]
            DA[DocumentAgent - BSE/NSE Scraping + Attached Filing Ingestion]
            MA[ModelingAgent - 3-Tier Financial Extraction]
            MIA[MarketIntelAgent - RSS & Peer Comps]
            SA[SynthesisAgent - Draft Note Composer]
            CA[ComplianceAgent - SEBI RA 2014 Audit]
        end

        subgraph ModelingLayer ["Financial Modeling & Valuation Core (Milestone 3)"]
            TSE[ThreeStatementEngine - Dynamic P&L / BS / CFS Circularity]
            WCS[Working Capital Engine - DSO, DIO, DPO & CCC]
            VBE[ValuationBandsEngine - 3Y/5Y Corridors & Z-Scores]
            DSE[DCF Sensitivity Engine - WACC x Terminal Growth Grid]
        end
    end

    subgraph DataLayer ["Persistence & Telemetry (PostgreSQL & Prisma)"]
        DB[(PostgreSQL 16)]
        RP[ResearchPlan & SubagentRuns]
        RH[ReportHistory & AuditLogs]
        TB[TrajectoryEventBus - In-Memory SSE]
    end

    subgraph RenderLayer ["Publication & Export Engine"]
        HRG[HtmlReportGenerator - Inline SVG & A4 CSS]
        PUP[Puppeteer Headless Engine]
        XLS[ExcelGenerator - 160+ Live Excel Formulas]
        PDF[Publication-Grade Research PDF]
    end

    UI --> PlanAPI & ExecAPI & StreamAPI & ValuationBandsAPI & DownloadAPI & ExcelAPI
    PlanAPI --> MPA
    ExecAPI --> SwarmLayer
    SwarmLayer --> ModelingLayer
    ModelingLayer --> DB & TB
    ValuationBandsAPI --> VBE
    DownloadAPI --> HRG --> PUP --> PDF
    ExcelAPI --> XLS
    RH --> DownloadAPI & ExcelAPI
```

---

## 🔄 Unified Workflow Architecture (Merged Multi-Agent Swarm & 3-Statement Engine)

> [!NOTE]
> **Mode Merger Architecture Update (#24)**
> Previously, the system separated Autonomous Swarm Research and 3-Statement Financial Modeling / Document Upload into separate operational modes.
> Under the **Mode Merger**, **Mode 1 (Autonomous Multi-Agent Research Swarm)** and **Mode 2 (Integrated 3-Statement Engine & Live-Formula Excel Modeling)** are unified into a **single workflow run**.
> Initiating coverage via the New Research Wizard launches one coordinated DAG execution that scrapes filings, ingests user attachments, builds circular 3-statement models, prepares live Excel formulas, gathers market intelligence, synthesizes the note, and conducts SEBI compliance checks in a continuous, deterministic pipeline.

The unified workflow run is governed by the `MasterOrchestrator` across a directed acyclic execution graph (DAG) consisting of 6 specialized milestones:

```mermaid
flowchart LR
    Goal([Natural Language Intent + Optional Attached PDF]) --> M1[1. Fetch Filings & Ingest PDF]
    M1 --> M2[2. Extract Financials & Forensics]
    M2 --> M3[3. Build 3-Statement DCF Model & Excel]
    M2 --> M4[4. Peer Benchmark & Market Intel]
    M3 --> M5[5. Synthesise Institutional Note]
    M4 --> M5
    M5 --> M6[6. SEBI Compliance Audit]
    M6 --> Done([Unified Report, Live Excel & Publication PDF])
```

### 1. MasterPlannerAgent (`src/lib/ai/planner/master-planner.ts`)
* **Role**: Translates natural-language investment intents (e.g. *"Initiation of coverage on Eternal Limited — 5-year DCF, compare margins vs M&M"*) along with optional user-attached filings (`uploadedDocument`) into a structured execution plan (`ResearchPlanRecord`).
* **Milestone Decomposition**: Dynamically provisions 6 typed execution milestones (`FetchDocumentsMilestone`, `ExtractFinancialsMilestone`, `BuildFinancialModelMilestone`, `PeerBenchmarkMilestone`, `SynthesiseMilestone`, `ComplianceAuditMilestone`).
* **Filing Enrichment Configuration**: Configures `FetchDocumentsMilestone` with `uploadedDocument` metadata (fileName, documentId, summary) so user-provided Annual Report/DRHP filings seamlessly inject into the downstream research pipeline.
* **Peer Extraction**: Performs LLM-assisted entity and peer extraction to identify benchmark candidates from the prompt.
* **Latency & Cost Estimation**: Computes aggregate estimates based on the configured research depth (`quick`, `standard`, `deep`).
* **Persistence**: Inserts the pending plan into the `ResearchPlan` database table linked to the active `ResearchSession`.

### 2. DocumentAgent (`src/lib/ai/subagents/document-agent.ts`)
* **Unified Document Ingestion**: Ingests user-provided Annual Report / DRHP PDFs directly into the research context while concurrently scraping official corporate disclosure archives from **BSE India** and **NSE India**.
* **Filing Classification**: Categorizes filings into annual reports, quarterly results, investor presentations, concall transcripts, and DRHP filings.
* **Credit Rating Intelligence**: Uses `credit-rating-tool.ts` to inspect exchange filings for credit rating agency actions (CRISIL, ICRA, CARE). Never fabricates ratings; if no filings are found, returns an empty rating profile.
* **Earnings Concall Transcripts**: Parses management commentary, capacity guidance, and margin outlook.

### 3. ModelingAgent (`src/lib/ai/subagents/modeling-agent.ts`)
* **Core Role in Milestone 3**: Directly drives the **Integrated 3-Statement Circular Engine** (`ThreeStatementEngine`) and Excel compiler (`ExcelGenerator`) to produce mathematically guaranteed valuations and 160+ active spreadsheet formulas.
* **3-Tier Data Architecture**:
  1. **Tier 1 (Audited Filings & Attached PDFs)**: Uses parsed financial statements from `DocumentAgent`.
  2. **Tier 2 (Opt-In Dev Scraper)**: `screener-scrape-tool.ts` is disabled by default (`ENABLE_SCREENER_SCRAPE=false`); production relies on official BSE/NSE filings, uploaded PDFs, and BYOK licensed data feeds.
  3. **Tier 3 (Explicit Fallback Baseline)**: If real filings and scrapers fail due to network restrictions or new listings, uses conservative baseline financial constants and sets `isDerivedFromRealData: false`.
* **Quantitative Valuation Engine**:
  - Deterministic 3-statement circularity with zero balance sheet discrepancy ($\Delta = \text{₹0.00}$).
  - 5-year forward projections (Revenue, EBITDA, Operating Margin, PAT, Adjusted EPS).
  - Working capital schedule: DSO, DIO, DPO and Cash Conversion Cycle (CCC).
  - WACC calculation based on capital structure, rating-graded cost of debt, and equity beta.
  - Multi-scenario DCF valuation: **Base Case**, **Bull Case** (+15% revenue CAGR, +100bps margin expansion), and **Bear Case** (-10% volume compression).
  - Terminal value sensitivity grid across terminal growth rates (4.0% – 6.0%) and WACC (11.0% – 14.0%).
  - 160+ live Excel formula compilation persisted on the report record.

### 4. MarketIntelAgent (`src/lib/ai/subagents/market-intel-agent.ts`)
* **Real News & Industry Feeds**: Uses `sector-news-deep-tool.ts` to scrape live **Google News RSS** and **The Economic Times RSS** targeted specifically to the company and its sector.
* **Peer Valuation Benchmarking**: Compares trading multiples (P/E, EV/EBITDA, P/B, Market Cap) against direct domestic and global competitors.

### 5. SynthesisAgent (`src/lib/ai/subagents/synthesis-agent.ts`)
* **Living Draft Construction**: Merges findings into 7 standardized institutional report sections:
  1. `executive_summary`: Investment thesis, target price rationale, and catalyst summary.
  2. `business_description`: Business model breakdown incorporating real filing titles and segment revenue contributions.
  3. `financial_analysis`: Operating performance, margin trajectory, and balance sheet health.
  4. `valuation`: Detailed DCF valuation scenarios and peer multiple benchmarking.
  5. `key_risks`: Downside risks, raw material exposure, and regulatory headwinds.
  6. `management_qa_highlights`: Direct quotes and guidance from earnings concall transcripts.
  7. `disclosures`: Mandatory statutory disclosures under SEBI Research Analyst regulations.
* **Data Source Tracking**: Emits a `DataSourceSummary` indicating which sections are backed by live exchange filings vs fallback models.

### 6. ComplianceAgent (`src/lib/ai/subagents/compliance-agent.ts`)
* **SEBI (Research Analysts) Regulations, 2014 Audit**: Verifies that statutory warnings, risk disclaimers, and analyst certifications are present.
* **Mathematical Validation**: Checks that valuation multiples, target prices, and historical margins are internally consistent.
* **Conflict of Interest**: Audits disclosures for financial interest, compensation, or market-making activity in the target security.

### 7. Durable Checkpointing, Refresh Recovery & Resume / Replay
* **Immediate Registration & Mid-Way History**: Creating a plan writes `ResearchPlan` to PostgreSQL immediately, and `/api/history` surfaces `running`, `pending`, `approved`, `throttled`, `paused`, `cancelled`, and `failed` runs in Coverage Universe so mid-way runs are never lost.
* **Per-Milestone Checkpoints (`SubagentRun`)**: Each milestone creates a `SubagentRun` row and updates it on completion (`status: "completed"`, `latencyMs`, `outputJson` checkpoint) or failure (`status: "failed"`, error details).
* **Refresh Recovery (`/api/agent/stream`)**: On SSE reconnect or page refresh, if the in-memory `TrajectoryBus` buffer is empty (e.g., serverless cold start or restart), `/api/agent/stream` reconstructs past steps from `ResearchPlan` + `SubagentRun` + `SandboxArtifact` rows and polls `SubagentRun` every 4s while the plan is `running`.
* **Resume & Replay (`/api/agent/execute`)**:
  - `mode: "resume"`: Restores outputs from completed `SubagentRun.outputJson` checkpoints, skips already-completed milestones, and resumes from the interrupted step.
  - `mode: "restart"`: Clears prior `SubagentRun` rows and `TrajectoryBus` history for the plan and replays from Step 1.

---

## 🖥️ Desktop Runtime (`desktop/`) & Monorepo Packages (`packages/*`)

* **Standalone Electron + PGlite Desktop App (`desktop/src/main.ts`)**: Bundles the Next.js standalone server (`NEXT_PUBLIC_EQUIGEN_RUNTIME=desktop`) with an embedded local PostgreSQL engine (`@electric-sql/pglite` via `pglite-prisma-adapter`) and automatic GitHub Release update notifications.
* **Zero-Key Installer Guarantee**: `scripts/prepare-desktop-bundle.mjs` strips all `.env*` files when packaging `desktop/app-bundle` so desktop users bring their own LLM and Financial Data keys in **Settings & API Keys**.
* **Pluggable BYOK Registry (`src/lib/byok/providers.ts`)**: Unified registry for LLM providers (Groq, OpenRouter, OpenAI, Anthropic, Google Gemini, Ollama) and Financial Data Providers, encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).
* **Workspace Monorepo Packages (`packages/*`)**:
  - `@equigen/model-engine`: Deterministic 3-statement financial model, DCF, sensitivity matrix, and Monte Carlo engine.
  - `@equigen/evidence-pack`: Exchange filing evidence linking and source-citation verification.
  - `@equigen/proposal-agent`: Structured cell/report diff proposal engine for analyst-approved edits.
  - `@equigen/results-pipeline`: Quarterly results extraction, unit normalization, and beat/miss variance reconciliation.
  - `@equigen/critical-alerts-engine`: Coverage-filtered corporate filing/news alert classifier and multi-sink dispatcher.

---

## 🧠 LLM Multi-Provider Architecture & Model Hub

EquiGen employs a multi-tiered, provider-agnostic LLM routing architecture designed for speed, budget elasticity, regulatory data integrity, and privacy. To balance high-velocity inference with zero-cost accessibility and institutional-grade reasoning, the system supports three operational tiers:

```mermaid
graph TD
    UserReq[Research Milestone / Copilot Request] --> PreFlight{Pre-Flight Budget & Size Check<br/>model-router.ts}
    
    subgraph Tier1 ["Tier 1: Cloud Freemium (Default)"]
        GroqPrimary["Groq LPU: openai/gpt-oss-120b<br/>(Primary Synthesis & Planning)"]
        GroqBulk["Groq LPU: openai/gpt-oss-20b<br/>(Bulk Extraction & High-TPD Chunks)"]
        GroqVision["Groq LPU: llama-3.2-11b-vision-preview<br/>(Table / Chart OCR)"]
        ORFree["OpenRouter: openrouter/free<br/>meta-llama/llama-3.3-70b-instruct:free<br/>(High-Context Fallback >8k tokens)"]
    end
    
    subgraph Tier2 ["Tier 2: Local & Air-Gapped (Zero Cost, No Rate Limits)"]
        OllamaLocal["Ollama Local Instance (http://localhost:11434/v1)<br/>llama3.3 | qwen2.5:32b | deepseek-r1:14b"]
    end
    
    subgraph Tier3 ["Tier 3: Institutional Paid BYOK"]
        ClaudeSonnet["Anthropic Claude 3.5 Sonnet / Haiku<br/>(@langchain/anthropic)"]
        OpenAIPrimary["OpenAI GPT-4o / GPT-4o-mini<br/>(@langchain/openai)"]
    end
    
    PreFlight -->|Local Configured| OllamaLocal
    PreFlight -->|BYOK Claude| ClaudeSonnet
    PreFlight -->|BYOK OpenAI| OpenAIPrimary
    PreFlight -->|Normal Cloud Path| GroqPrimary
    PreFlight -->|Prompt > 8,000 tokens| ORFree
    GroqPrimary -->|429 Rate Limit / TPD Exhausted| GroqBulk
    GroqBulk -->|Groq Failover| ORFree
```

### 1. Provider Tiers & Supported Models

| Tier | Provider | Model ID | Primary Role & Allocation | Context / Quota Profile |
| :--- | :--- | :--- | :--- | :--- |
| **Cloud Freemium** | **Groq LPU** | `llama-3.3-70b-versatile` | Primary Report Synthesis, Master Planning, Concall Q&A, SEBI Compliance Audit | High throughput, fast response |
| **Cloud Freemium** | **Groq LPU** | `llama-3.1-8b-instant` | High-throughput parallel PDF chunk extraction, financial statement pre-parsing | Lightweight, high daily quota |
| **Cloud Freemium** | **Groq LPU** | `llama-3.2-11b-vision-preview` | Multi-modal OCR for scanned filing pages, balance sheet graphics, and charts | Vision-enabled, high-speed table extraction |
| **Cloud Freemium** | **OpenRouter** | `openrouter/free` | Copilot conversational turns, dynamic free model pool switching | Automated zero-cost router |
| **Cloud Freemium** | **OpenRouter** | `meta-llama/llama-3.3-70b-instruct:free` | High-context fallback when prompt exceeds Groq's token ceiling | 128k context window, avoids HTTP 413 |
| **Local / Offline** | **Ollama** | `llama3.3:70b`, `qwen2.5:32b`, `deepseek-r1:14b/70b` | Private, confidential on-premise execution; zero API keys, infinite TPM/TPD | Hardware-dependent, OpenAI-compatible API (`/v1`) |
| **Paid BYOK** | **Anthropic** | `claude-3-7-sonnet`, `claude-3-5-sonnet-latest`, `claude-3-5-haiku-latest` | Institutional-grade equity research notes, complex multi-segment breakdown | 200k context, state-of-the-art financial reasoning |
| **Paid BYOK** | **OpenAI** | `gpt-4.5`, `gpt-4o`, `o3-mini`, `gpt-4o-mini` | Enterprise institutional deployment via Azure or OpenAI BYOK keys | High throughput, deterministic structured output |
| **Paid BYOK** | **Google Gemini** | `gemini-2.5-pro`, `gemini-2.0-flash` | Ultra-long document context (Annual Reports / DRHPs) | 1M+ token context window |

### 2. Subagent Model Mapping & Architectural Justification

Every agent in the swarm is mapped to a model chosen specifically for its operational profile:

1. **`MasterPlannerAgent` (`src/lib/ai/planner/master-planner.ts`)**:
   - **Model**: `openai/gpt-oss-120b` (or local `llama3.3` / `claude-3-5-sonnet`).
   - **Why**: Milestone decomposition requires complex instruction following to extract ticker symbols, identify competitors, and structure a 6-milestone DAG without hallucinations.
2. **`DocumentAgent` (`src/lib/ai/subagents/document-agent.ts`)**:
   - **Model**: `openai/gpt-oss-20b` for chunk-level parsing; `openai/gpt-oss-120b` for concall management guidance extraction; `llama-3.2-11b-vision-preview` for scanned reports.
   - **Why**: High token throughput is required when processing 100+ page annual filings. Bulk models provide a 1,000,000 TPD quota lane.
3. **`ModelingAgent` (`src/lib/ai/subagents/modeling-agent.ts`)**:
   - **Model**: **Intentional Non-LLM Architecture** (`three-statement-engine.ts`, `python-executor.ts`).
   - **Why**: LLMs are notoriously prone to arithmetic drift and floating-point errors. All DCF valuation, working capital schedules, circularity loops, and sensitivity grids are computed purely via deterministic TypeScript algorithms and sandboxed Python code. The LLM is only used to normalize raw filing strings into structured input parameters.
4. **`MarketIntelAgent` (`src/lib/ai/subagents/market-intel-agent.ts`)**:
   - **Model**: `openai/gpt-oss-120b` with RSS ingestion tools.
   - **Why**: Extracts sentiment, catalyst events, and peer comparative multiples from live Google News and Economic Times feeds.
5. **`SynthesisAgent` (`src/lib/ai/subagents/synthesis-agent.ts`)**:
   - **Model**: `openai/gpt-oss-120b` or `claude-3-5-sonnet`.
   - **Why**: Composes publication-grade institutional prose across 7 report sections. Implements an automatic prompt trim safeguard (capped at 12,000 characters) to ensure requests never trip provider rate limits.
6. **`ComplianceAgent` (`src/lib/ai/subagents/compliance-agent.ts`)**:
   - **Model**: `openai/gpt-oss-120b`.
   - **Why**: Validates cross-section figures and enforces mandatory SEBI Research Analyst (2014) statutory clauses.
7. **`Centralized AI Copilot` (`src/lib/ai/central-client.ts`, `/api/agent/chat`)**:
   - **Model**: Fallback ladder: `Groq 120B` → `Groq Qwen 27B` → `OpenRouter Free` → `Ollama / BYOK`.
   - **Why**: Provides conversational streaming responses while grounding every answer in active report data and live exchange filings.

### 3. Pre-Flight Token Sizing, Rate Limiting & Fallback Ladders

To eliminate HTTP 413 (Payload Too Large) and HTTP 429 (Rate Limit Exceeded) errors, EquiGen features a proactive token management layer (`src/lib/ai/model-router.ts`):

1. **Pre-Flight TPM & Size Check**:
   - Before dispatching an inference request, `estimateTokens(promptText) + 1200` calculates total token load.
   - If the estimated size exceeds Groq's model ceiling (e.g., > 6,000–8,000 TPM), the router immediately reroutes the request to OpenRouter's 128k context model (`meta-llama/llama-3.3-70b-instruct`) or the bulk 20B model *before* firing the network request.
2. **Quota-Segregated Fallback Lanes**:
   - Groq provides separate quota pools per model family. If `openai/gpt-oss-120b` nears its daily limit (~97k TPD), the system shifts calls to `openai/gpt-oss-20b` (1,000,000 TPD lane), preventing whole-pipeline lockouts.
3. **Persistent Token Budget Store (`src/lib/ai/budget/postgres-store.ts`)**:
   - Distributed worker processes coordinate token expenditure via PostgreSQL (`tokenBudgetManager`), ensuring multi-tenant or concurrent runs do not breach global provider quotas.
4. **Fail-Closed Financial Integrity Principle**:
   - In accordance with institutional research standards, EquiGen enforces **Accuracy Over Availability**. If all verified models and fallbacks fail, the system throws a structured error rather than synthesizing hallucinated target prices or financial metrics.

---

## 📊 Integrated 3-Statement Financial Engine & Live-Formula Excel Modeling

> **Milestone 3 Execution Core**
> During Milestone 3 (`BuildFinancialModelMilestone`) of the unified research run, EquiGen invokes a professional-grade circular 3-statement financial engine (`src/lib/financial-modeling/three-statement-engine.ts`) and live-formula Excel generator (`src/lib/excel/excel-generator.ts`). This bridges qualitative filing intelligence with mathematically deterministic valuation.

```mermaid
flowchart TD
    subgraph IncomeStatement ["1. Income Statement (P&L)"]
        REV[Revenue: P x Q Build] --> EBITDA[EBITDA & Margins]
        EBITDA --> DAE[Depreciation & Amortization]
        DAE --> EBIT[EBIT / Operating Profit]
        EBIT --> INT[Net Interest Expense]
        INT --> EBT[Profit Before Tax]
        EBT --> TAX[Corporate Tax]
        TAX --> PAT[Net Profit / PAT]
    end

    subgraph BalanceSheet ["2. Balance Sheet (BS)"]
        WC_SCHED[Working Capital Schedule: DSO, DIO, DPO]
        CAPEX_SCHED[Fixed Asset Schedule: Capex -> Gross Block]
        DEBT_LOOP[Debt Schedule & Revolver Feedback]
        CASH_BAL[Ending Cash & Equivalents]
        BS_CHECK[Check: Assets = Liabilities + Equity (Δ = ₹0.00)]
    end

    subgraph CashFlow ["3. Cash Flow Statement (CFS)"]
        CFO[Cash Flow from Operations: PAT + NonCash - ΔNWC]
        CFI[Cash Flow from Investing: -Capex]
        CFF[Cash Flow from Financing: -Debt Repayment - Dividends]
        NET_CASH[Net Change in Cash: CFO + CFI + CFF]
    end

    PAT --> CFO
    DAE --> CFO
    WC_SCHED -->|Δ Working Capital| CFO
    CAPEX_SCHED -->|Capex & D&A| DAE & CFI
    NET_CASH --> CASH_BAL
    DEBT_LOOP --> INT & CFF
    CASH_BAL --> BS_CHECK
```

### Key Capabilities of the 3-Statement Engine
1. **Dynamic Statement Circularity**:
   - P&L Net Income feeds Operating Cash Flow.
   - Non-cash Depreciation & Amortization flows from the Capex/Fixed Asset schedule into both P&L and Cash Flow.
   - Net Working Capital changes ($\Delta \text{NWC}$) derived from DSO, DIO, and DPO directly adjust operating cash flow.
   - Ending cash on the Cash Flow statement updates the Balance Sheet cash line item, verifying total assets equal total liabilities and equity with **$\Delta = \text{₹0.00}$ balance sheet discrepancy**.
2. **Operational Working Capital Schedule**:
   - Receivables governed by **Days Sales Outstanding (DSO)**: $\text{Receivables} = (\text{Revenue} \times \text{DSO}) / 365$.
   - Inventory governed by **Days Inventory Outstanding (DIO)**: $\text{Inventory} = (\text{COGS} \times \text{DIO}) / 365$.
   - Payables governed by **Days Payable Outstanding (DPO)**: $\text{Payables} = (\text{Operating Expenses} \times \text{DPO}) / 365$.
   - Live **Cash Conversion Cycle (CCC)** metric: $\text{CCC} = \text{DSO} + \text{DIO} - \text{DPO}$.
3. **Institutional Excel Export with 160+ Live Formulas** (`src/lib/excel/excel-generator.ts`):
   - Rather than static numeric dumps, the `.xlsx` export generates active calculation trees with Excel formulas (`=SUM()`, `=EBITDA-Capex-ΔWC`, `=PV()`, `=NPV()`).
   - Analysts can modify operational driver assumptions in Microsoft Excel or Google Sheets, and all financial statements and DCF fair values recalculate instantaneously.

---

## 📈 Historical Valuation Multiples Bands Engine (P/E & EV/EBITDA)

EquiGen provides cyclical valuation context by charting current multiples against 3-year and 5-year statistical corridors ([valuation-bands-engine.ts]).

### 1. Statistical Standard Deviation Corridors
For any NSE/BSE listed company, the engine fetches monthly price history and aligns it with TTM fundamental metrics (EPS and EBITDA per share), deriving historical multiples ($M_t$):
- **Sample Mean ($\mu$)**: $\mu = \frac{1}{N}\sum_{t=1}^N M_t$
- **Sample Standard Deviation ($\sigma$)**: $\sigma = \sqrt{\frac{1}{N-1}\sum_{t=1}^N (M_t - \mu)^2}$
- **Valuation Corridors**: $+2\sigma$, $+1\sigma$, $\text{Mean}$, $-1\sigma$, $-2\sigma$.
- **Implied Price Corridors**: $\text{Price Band}(k\sigma, t) = (\mu + k\cdot\sigma) \times \text{Metric}_t$.

### 2. Statistical Regime Classification & Z-Scores
The engine calculates the current multiple's Z-Score ($Z = (M_{\text{current}} - \mu) / \sigma$) and classifies the valuation regime:
| Z-Score Range | Valuation Regime | Institutional Significance |
| :--- | :--- | :--- |
| $Z \ge +2.0\sigma$ | **Extreme Cyclical Peak (+2σ)** | Severe multiple compression risk; historical cycle top. |
| $+1.0\sigma \le Z < +2.0\sigma$ | **Elevated (+1σ to +2σ)** | Requires aggressive earnings delivery; multiple expansion capped. |
| $-1.0\sigma \le Z \le +1.0\sigma$ | **Fair Value Corridor (±1σ)** | Balanced risk-reward; stock compounds with earnings/FCF. |
| $-2.0\sigma \le Z < -1.0\sigma$ | **Discounted (-1σ to -2σ)** | Attractive discount corridor with margin of safety. |
| $Z < -2.0\sigma$ | **Deep Value / Cyclical Trough (-2σ)** | Extreme undervaluation; asymmetric contrarian entry for cyclicals. |

### 3. Empirical Mean-Reversion Alpha Tracking
The engine analyzes historical touchpoints where the stock reached extreme bands ($\ge +2\sigma$ or $\le -2\sigma$) and tracks the subsequent 12-month forward return, providing institutional committees with empirical mean-reversion probabilities.

---

## 🏢 Workspace-First Institutional OS & Presentation Layer

EquiGen organizes coverage around a persistent **Workspace-First OS** (`WorkspaceView.tsx`, `UnifiedReportView.tsx`) pairing live deterministic models, diff review, immutable change logs, and embedded copilot workflows:

1. **Interactive Multi-Version Workbook & Diff Viewer** (`WorkbookDiffViewer.tsx`, `/api/workspace/[ticker]`):
   - Single-line horizontally scrollable toolbar (`overflow-x-auto no-scrollbar`) with portal-anchored version selector (`v1`, `v2`, `v3`, ...) and File dropdowns so long multi-year version histories never crowd or clip controls.
   - Switches seamlessly between **Interactive Excel Grid** and **AI Diff Review**, supporting `Values` vs `fx` formula display, sheet/changed-cell filtering, pairwise version variance, and SEBI supervisory **Accept / Reject** sign-off.
2. **Embedded Workspace AI Copilot Drawer** (`WorkspaceCopilotDrawer.tsx`, `src/lib/ai/central-client.ts`):
   - Directly embedded in the workspace alongside active spreadsheets and change logs, with 1-click proposal inspection and application (`/api/workspace/[ticker]/proposal`).
   - Grounded via `buildReportContextMarkdown` across 11 structured context sections: company summary, recommendation, 5-year audited financials, forensic health scores, DCF/working-capital drivers, SWOT/risks, concall transcripts & guidance, **5W Immutable SEBI RA Audit Ledger** (`formatWorkspaceChangelogMarkdown`), and active multi-statement sheet state (`formatWorkspaceModelSummaryMarkdown`).
3. **Immutable 5W Change Log** (`workspaceManager.ts`):
   - Cryptographically SHA-256 hash-chained audit ledger recording **Who** (analyst + SEBI Reg No), **What** (metric & old→new delta), **Why** (trigger + filing reference + citation), **When** (timestamp), and **Where** (sheet + cell coordinate), exposed uniformly to the UI, Copilot, and MCP.
4. **Investment Committee (IC) Memo & Variant Perception**:
   - 1-click clipboard-exportable IC memorandum containing rating, target price, CMP, upside, downside protection, quality score, and scenario targets.
   - Explicit contrast between **Market Consensus Expectation** and **EquiGen Variant Perception (Contrarian View)**.
5. **Interactive 3-Statement DCF Modeler** ([ScenarioModeler.tsx]):
   - Unified KPI header strip with formatted Indian numbers (`formatCrores`).
   - Fast scenario presets: Consensus Base, Bull (+16% Rev), Bear (7% Rev), and Working Capital Stress (+30d DSO).
   - Sub-tabbed views: *Model Drivers & Working Capital*, *5Y Projected Statements*, and *Valuation Sensitivity Grid*.
6. **Interactive Valuation Bands Chart** ([ValuationBandsChart.tsx]):
   - Interactive SVG charting of stock prices against $\pm 1\sigma, \pm 2\sigma$ corridors.
   - Switchers for P/E vs EV/EBITDA, 3Y vs 5Y horizons, and Price (₹) vs Multiples (x).
7. **Forensic Accounting & Quality Audit** ([ForensicAuditCard.tsx]):
    - Overall Quality Health Score (0-100) and Risk Classification (LOW / MODERATE / HIGH / **NOT ASSESSED**).
    - Cash Flow Quality (CFO/PAT ratio and CFO-PAT divergence).
    - Accrual Quality — **single-factor accrual indicator**, explicitly *not* the 8-variable Beneish M-Score. The full model needs receivables, depreciation, SG&A and prior-year comparatives for all eight variables (DSRI, GMI, AQI, SGI, DEPI, SGAI, LVGI, TATA); Indian exchange disclosures available to this system do not carry them. The output is labelled `single_factor_accrual_indicator` with `isBeneishMScore: false` so a consumer cannot mistake it.
    - Solvency Structure — the **Altman Z-Score factor form** (Z = 1.2·X1 + 1.4·X2 + 3.3·X3 + 0.6·X4 + 0.999·X5), computed only when all five factors are disclosed. Retained earnings and total liabilities are required; they are never estimated. When any factor is missing the metric reports `not_assessed` and names the missing items.
    - Governance & Capital Allocation Audit (Promoter pledging, institutional holding, audit qualification flags).
    - **Coverage disclosure**: every metric that could not be computed is listed with its reason, and a company with no verifiable inputs reports `NOT ASSESSED` rather than a clean score. Absence of evidence is never rendered as a pass.
8. **Regulatory Certification & SEBI RA Sign-Off** ([SignoffModal.tsx]):
   - Reviewer identity stamping, SEBI registration number validation (`INH...`), and cryptographic audit trail.

---

## 📡 Real-Time Telemetry & Steering Architecture

### SSE Trajectory Stream (`src/app/api/agent/stream/route.ts`)
The orchestrator publishes lifecycle events to an in-memory `TrajectoryEventBus`, streamed to the frontend via Server-Sent Events (SSE):

| Event Name | Description |
| :--- | :--- |
| `plan_created` | Master planner generated the execution graph. |
| `milestone_started` | An execution milestone transitioned to running state. |
| `subagent_start` | A specialized subagent was dispatched. |
| `tool_call` | An external tool (web scraper, RSS feed, filing parser) was invoked. |
| `draft_updated` | A research section was generated/updated in real time. |
| `steering_applied` | Analyst guidance or milestone adjustment took effect. |
| `plan_complete` | All 6 milestones finished; report persisted to database. |
| `plan_failed` | Execution aborted due to quota or network failure. |

### Analyst Steering Panel (`src/components/SteeringPanel.tsx`)
* **Human-in-the-Loop Interventions**: Certified analysts can pause execution, modify valuation assumptions (e.g. adjust WACC, terminal growth rate), skip milestones, or abort execution.
* **Real-Time Step Synchronization**: Progress bar tracks execution milestones directly (Step 1 of 6: 17% → Step 6 of 6: 100%).

---

## 📄 Publication Engine: Print-Ready HTML & PDF Generation

EquiGen utilizes a two-stage rendering pipeline for generating research PDFs:

```mermaid
graph LR
    Data[ReportHistory Data] --> Detect{Autonomous or Manual?}
    Detect -->|Autonomous| AutoHTML[HtmlReportGenerator.generateAutonomousHTML]
    Detect -->|Manual| ManualHTML[HtmlReportGenerator.generateHTML]
    AutoHTML --> Puppeteer[Puppeteer Headless Browser]
    ManualHTML --> Puppeteer
    Puppeteer --> PDF[A4 Print PDF with SEBI RA Attestation]
```

1. **`HtmlReportGenerator` (`src/lib/ai/html-report-generator.ts`)**:
   - Compiles markdown tables, bullet lists, blockquotes, and inline financial metrics into print-optimized A4 HTML.
   - Embeds inline SVG financial charts without external runtime charting dependencies.
   - Enforces strict CSS page break rules (`@page { size: A4 portrait; margin: 0; }`, `.page { page-break-after: always; }`).
2. **`PDFGenerationService` (`src/lib/pdf/index.ts`)**:
   - Launches headless Puppeteer with Chrome print parameters (`printBackground: true`, zero margins).
   - Injects the SEBI RA certification block, reviewer credentials, and statutory disclaimer.
   - Caches the compiled base64 PDF directly in the `ReportHistory.pdfBase64` column for instant subsequent downloads.

---

## 🛡️ Data Integrity & Transparency Safeguards

To prevent hallucinated data in financial research, EquiGen implements strict data provenance rules:

1. **Terminal Data Quality Report**:
   At the conclusion of each autonomous pipeline execution, the `MasterOrchestrator` logs a structured terminal summary:
   ```
   ================================================================================
   [MasterOrchestrator] ═══ DATA QUALITY REPORT: Eternal Limited (ETERNAL) ═══
     Total Latency : 48.2s
     Data Quality  : 5/6 sources live
     Model Fallback: NO (Live Extracted Data)
     - Company Filings  : LIVE (BSE/NSE Exchange Disclosures)
     - Financials Source: LIVE (Extracted from 4 filing disclosures)
     - DCF Valuation    : REAL (Derived from audited statements)
     - Credit Rating    : LIVE (CRISIL AA/Stable from BSE filing)
     - Sector News      : LIVE (Google News + ET Markets RSS)
     - Peer Benchmarking: LIVE (Live Domestic Peering Multiples)
   ================================================================================
   ```
2. **Fallback Disclaimers**: If exchange filings cannot be retrieved (e.g. network rate limit or unlisted security), the pipeline marks `modelFallback: true` and explicitly appends statutory disclaimers to both the UI draft and the exported PDF.
3. **No Synthetic Data in Researched Reports**: `/api/download` prioritizes the real researched sections from `ReportHistory` over ad-hoc synthetic heuristics.
4. **Strict "Filings-Only" Default Mode & Provenance Citations**:
   - **Institutional Trust Posture**: To satisfy the strictest buy-side and sell-side diligence standards, EquiGen operates in **`filings_only` mode by default**.
   - **Primary Grounding**: All financial models, historical series, margin assertions, and valuation multiples are sourced strictly from audited company filings (BSE/NSE statutory corporate filings, audited annual reports, quarterly investor presentations, and exchange-filed earnings concalls).
   - **Gated Secondary Media**: External news (Google News / Economic Times RSS) is disabled by default. If an analyst opts into `allow_external_news` for sector context, external signals are segregated and tagged with explicit `[External Source: ...]` badges so they can never be mistaken for primary filings.
   - **Granular Citation Tagging**: In the Living Draft and exported artifacts, citations clearly distinguish **Primary Statutory Disclosures** (emerald badge) from **Optional Outside Sources** (amber badge).

---

## ⚡ Results-Day Wedge: Real-Time Event Processing, Variance Engine & Living Thesis

```mermaid
flowchart TD
    subgraph Ingestion ["1. Real-Time Ingestion Layer"]
        BSE[BSE Announcements Poller] --> ES[EventSource Interface]
        NSE[NSE Announcements Poller] --> ES
        ES --> DEDUP[ISIN & Scrip Entity Resolution]
        DEDUP --> SCORE[Deterministic Relevance Classifier]
    end

    subgraph Alerting ["2. Alerting & Feed Boundary"]
        SCORE --> CRIT{Critical Alert?}
        CRIT -->|Yes: CEO/CFO, Auditor, Downgrade| SSE_CRIT[SSE Stream: Priority Popup Toast]
        CRIT -->|No: Routine Announcement| SSE_DIG[SSE Stream: Digest Lane]
    end

    subgraph Processing ["3. Automated Variance & Thesis Pipeline"]
        SCORE -->|Quarterly Results Filing| EXTR[Quarterly Results Parser]
        EXTR --> UNIT_CHK[Lakhs vs Crores & Consolidated Detection]
        UNIT_CHK --> VAR_ENG[Variance Engine: Actuals vs Model Forecast]
        VAR_ENG --> VC[Variance Card & Provenance Delta]
        VC --> WHAT_IF[What-If Rerun Engine: Target Price Diff]
        VC --> THESIS[Living Thesis Evaluator: Intact / Drifting / Broken]
        WHAT_IF --> NOTE[Results Update Note Generator]
        THESIS --> NOTE
        NOTE --> GATE{Distribution Gate: Consistency & SEBI Audit}
        GATE -->|Passed| PUB[Publication PDF & Live Excel]
    end
```

### 1. Standalone Package: `@equigen/critical-alerts-engine` & Multi-Channel Disclosures Feed
- **Decoupled Standalone Package** (`packages/critical-alerts-engine/`): Engineered as a standalone, re-usable microservice independent of the Next.js web application. Can run embedded inside the dashboard or deployed as a 24/7 background worker daemon.
- **Analyst-Targeted Coverage Filtering (`CoverageFilter`)**: Restricts ingestion and alerting exclusively to the specific companies and tickers the analyst is actively modeling. Completely eliminates market-wide noise across 5,000+ listed equities.
- **Deterministic Critical Rules Classifier** (`src/classifier.ts`): Applies microsecond deterministic regex matching without LLM dependencies or hallucination to flag high-severity material events:
  - 🚨 **Statutory Auditor Resignations & Adverse Opinions**: Immediate institutional red flag.
  - 👔 **Executive Leadership Changes**: CEO, CFO, MD, and Key Managerial Personnel (KMP) exits and appointments.
  - 📉 **Credit Rating Downgrades**: Downgrades, negative watches, and outlook revisions from CRISIL, ICRA, CARE, India Ratings.
  - ⚖️ **Regulatory Actions**: SEBI, RBI, or IRDAI show-cause notices, search/inspection orders, and penalty directions.
  - 💼 **M&A, Demergers & Open Offers**: Schemes of arrangement and takeover disclosures.
  - 🔒 **Promoter Pledges & Block Stakes**: Invocations, revocations, and major open-market block sales under SEBI SAST.
  - 💰 **Capital Raises**: QIPs, rights issues, and preferential warrant allotments.
  - 📊 **Earnings Guidance Shifts**: Forward margin/revenue revisions and quarterly IndAS financial results.
- **SHA-256 Deduplication** (`src/deduplicator.ts`): Computes deterministic hashes across exchange, scrip code, headline, timestamp, and attachment URLs, guaranteeing zero duplicate alerts.
- **Institutional Relevance Scorer** (`src/relevance.ts`): Scores disclosures from 0 to 100 and partitions them into **Priority Lane** (immediate alert) vs **Digest Lane** (routine updates).
- **Multi-Channel Pluggable Sinks (`INotificationSink`)**:
  - `WhatsAppNotificationSink`: Formatted mobile alerts delivered via Meta WhatsApp Cloud API or Twilio.
  - `TelegramNotificationSink`: Direct Markdown alerts sent to analyst Telegram channels or bots.
  - `EventBusSink`: Real-time SSE push into EquiGen's web dashboard via `/api/events/stream`.
  - `WebhookSink`: Generic HTTP webhooks for Slack, Zapier, or internal trading desks.
- **Standalone Daemon Runner** (`src/standalone-runner.ts`): CLI runner deployable via Docker, PM2, or Kubernetes to run continuously with zero web dependencies.

### 2. Live Exchange Quote Architecture & Zero-Cost Anti-Throttling Cache
- **Multi-Tier Exchange Failover Hierarchy** (`/api/market/quote`, `src/lib/ai/tools/`):
  1. **Tier 1 (Direct Official NSE India)**: `src/lib/ai/tools/nse-quote-tool.ts` queries `nseindia.com/api/quote-equity` with Akamai-compliant session management, fetching real-time `lastPrice`, `pChange`, `issuedSize` (post-bonus share counts), and 52-week ranges.
  2. **Tier 2 (Direct Official BSE India)**: `src/lib/ai/tools/bse-financial-data-tool.ts` queries `api.bseindia.com` for primary BSE listings and secondary validation.
  3. **Tier 3 (Yahoo Finance Gateway)**: `src/lib/ai/tools/yahoo-financials-tool.ts` queries `.NS` and `.BO` real-time quotes with calculated `change1D = ((regularMarketPrice - chartPreviousClose) / chartPreviousClose) * 100`, ensuring the 1-day change badge never disappears.
- **Market-Hours Aware In-Memory Caching** (`src/lib/market-data/quote-cache.ts`):
  - **Session Awareness (`isIndianMarketOpen`)**: Checks active Indian market sessions (Monday–Friday, 09:15 to 15:30 IST).
  - **Dynamic TTLs**: Active market trading hours use a **30-second fresh TTL** with a 60-second SWR grace window; off-market hours (nights, weekends, market holidays) use a **2-hour fresh TTL** because prices do not change. Eliminates 98% of unnecessary exchange hits.
  - **HTTP Cache Headers**: Returns `public, s-maxage=30` during market hours and `public, s-maxage=7200` off-market for browser and CDN caching.
- **In-Flight Request Deduplication (Coalescing)**: Concurrent incoming requests for the same ticker (e.g. 5 analysts opening Reliance simultaneously) await the exact same in-flight Promise, resulting in **exactly 1 network call** to the exchange.
- **Client-Side SWR Hydration & Force Refresh**:
  - Main report view (`FinancialHero.tsx`) hydrates from module memory and `sessionStorage` in 0ms with zero layout shift, revalidating in the background. Features a manual force-refresh button inside the `LIVE NSE` badge.
  - Stock Screener (`StockScreener.tsx`) preserves quotes in module scope for instant tab-switching without re-fetching.
- **BYOK (Bring Your Own Key) Market Data Provider Ready**:
  - Canonical internal normalization schema (`currentPrice`, `change1D`, `marketCapCr`, `trailingPE`).
  - Pluggable provider adapter pattern allowing users to bring their own FMP, TwelveData, Zerodha Kite Connect, or Alpha Vantage API keys using EquiGen's existing AES-256-GCM database encryption (`prisma.apiKey`).

### 3. Institutional Sum-of-the-Parts (SOTP) Valuation Engine
- **Conglomerate & Holding Company Architecture** (`src/lib/financial-modeling/sotp-valuation-engine.ts`):
  - Evaluates diversified conglomerates (e.g. Reliance Industries, L&T, Tata Sons) by valuing distinct business divisions individually (O2C, Telecom/Jio, Retail, Green Energy).
  - Supports multiple division valuation methodologies: EV/EBITDA, EV/Sales, P/E, or standalone DCF.
- **Holding Company Discount**: Configurable conglomerate discount (typically 10% to 25%) applied to pre-discount net equity value to account for corporate overhead and capital allocation friction.
- **Consolidated Net Debt Deduction**: Deducts corporate-level debt to derive the exact Per-Share Equity Fair Value.
- **Interactive Breakdown Card** (`SotpBreakdownCard.tsx`): Surfaces segment enterprise values, percentage contributions to aggregate value, and discount reconciliation directly in the research workspace.

### 4. Quarterly Results Parser & Automated Variance Engine
- **Structured Extraction** (`src/lib/parsers/quarterly-results-extractor.ts`): Automatically extracts Revenue, EBITDA/Operating Profit, PAT, EPS, and segment breakdowns from quarterly filing tables.
- **Sanity Auditing & Unit Mismatch**: Detects standalone vs. consolidated disclosures, asserts financial validity, and flags potential lakhs-vs-crores unit mismatches.
- **Deterministic Variance Calculation** (`src/lib/variance/variance-calculator.ts`, `/api/variance-forecast`): Compares extracted actuals directly against stored model forecasts. Computes exact basis point differences in code and links each figure to its source filing table.

### 5. Sector-Specific Valuation: Banking & Financials Engine
- **Banking Valuation Architecture** (`src/lib/financial-modeling/banking-valuation-engine.ts`): Specialized engine for banks and NBFCs calculating Net Interest Margin (NIM), Cost of Funds, Credit Costs, GNPA/NNPA ratios, CASA %, Return on Equity (RoE), and Price-to-Book (P/B).
- **Valuation Methods**: Employs Residual Income and P/BV multiple valuation.
- **Working Capital Suppression**: Cleanly eliminates non-applicable industrial metrics (DSO, DIO, CCC) from banking coverage notes.

### 6. Interactive What-If Engine & Excel Round-Trip
- **What-If Valuation Rerun** (`src/lib/financial-modeling/what-if-engine.ts`, `/api/what-if`): Enables analysts to adjust key assumptions (e.g. volume growth, terminal margins) from the Variance Card and immediately receive the updated Target Price and valuation matrix.
- **Audit Logging**: Every estimate revision is permanently logged with the trigger event, prior assumptions, updated values, timestamp, and analyst ID.
- **Excel Round-Trip Importer** (`src/lib/excel/excel-importer.ts`, `/api/excel/import`): Allows analysts to modify models offline in Microsoft Excel and re-import drivers into EquiGen with automated bounds validation and parameter diffs.

### 7. Living Thesis Ledger
- **Thesis Claim Tracking** (`src/lib/thesis/thesis-evaluator.ts`): Formalizes investment theses into verifiable atomic claims (`ThesisClaim`) tied to key drivers and break thresholds.
- **Continuous Evaluation**: Following each earnings release or price movement, claims are classified as **Intact**, **Drifting**, or **Broken** based on empirical evidence, creating an immutable history of variant perception.

### 8. Model Context Protocol (MCP) Server
- **Tool Exporter** (`src/lib/mcp/server.ts`, `/api/mcp`): Implements the standard Model Context Protocol (JSON-RPC 2.0), exposing 17 tools so external AI assistants (ChatGPT, Claude Desktop, Cursor) and internal agents have complete access to EquiGen's models, 5W change log, workspace, and report sections:
  * **Institutional Valuation**: `valuation_engine` (deterministic 3-statement DCF & Banking P/BV-RoE), `variance_check` (actuals vs estimates variance), and `compliance_check` (SEBI Research Analysts Regulations 2014 rules).
  * **Workspace Lifecycle**: `workspace_list_versions`, `workspace_create_version` (SHA-256 chained versions), `workspace_accept_version` (SEBI RA formal sign-off), `workspace_reject_version` (rollback to prior baseline), `workspace_get_overview` (360-degree workspace snapshot).
  * **Interactive Spreadsheets**: `workspace_read_model` (sheets, cell ranges, formulas, and citations), `workspace_update_cell` (in-place spreadsheet cell mutation).
  * **Pairwise Variance & Proposals**: `workspace_compare_versions` (pairwise diffs across any two versions, cell changes, and driver proposals).
  * **5W Audit Provenance, Evidence & Report Sections**: `workspace_get_changelog` (immutable SHA-256 audit ledger with Who/What/Why/When/Where provenance), `workspace_query_audit_trail` (filterable 5W audit search by ticker, cell, metric, version, or actor), `workspace_get_evidence_pack` (statutory filing excerpts), `report_get_data` (section-filtered institutional report data: summary, financials, valuation, forensic, concall, disclosures, SWOT), `workspace_list_files` (workspace file hierarchy), and `workspace_manage_notes` (analyst thesis notes).

---

## 🗄️ Database Schema Overview (PostgreSQL via Prisma)

* **`Organization`**: Multi-tenant workspace boundary with custom branding logo and primary/accent colors.
* **`User`**: User accounts with role-based permissions (`admin`, `analyst`, `reviewer` with SEBI registration numbers).
* **`UserSession`**: Live tenant sessions carrying JWT expiration and revocation checkpoints.
* **`ApiKey`**: AES-256-GCM encrypted provider API keys (`groq`, `openai`, `anthropic`, `openrouter`) tied to organizations.
* **`TenantApiKey`**: Tenant-scoped API keys (`eq_live_...` SHA-256 hashed) with rate limits and scopes for programmatic/MCP access.
* **`CompanyWorkspace`**: Persistent ticker workspace container (`orgId`, `ticker`, `currentVersion`, `activeModelId`).
* **`ModelVersion`**: Snapshots of deterministic `workbookJson`, target price, WACC, `ModelChangeDetail[]` diffs, and SHA-256 `recordHash`/`previousHash` chain.
* **`WorkspaceProposal`**: AI Copilot and Swarm cell modification proposals (`pending`, `approved`, `rejected`) awaiting analyst sign-off.
* **`CoverageCompany`**: Company coverage universe (ticker, company name, BSE scrip code, NSE symbol, ISIN, sector, active monitoring flag).
* **`MarketEvent`**: Shared exchange announcements and corporate filings scraped from BSE/NSE with category, headline, PDF link, and criticality score.
* **`EventState`**: Tenant-scoped status of market events (`new`, `read`, `dismissed`, `converted_to_note`).
* **`ThesisClaim`**: Discrete investment thesis statements and quantitative thresholds monitored over time (`intact`, `drifting`, `broken`).
* **`Subscription`**: Tenant billing status, tier (`starter`, `pro`, `desk`), billing cycle, and seat quota.
* **`BillingEvent`**: Idempotent audit ledger of provider webhook events and quota transactions.
* **`ResearchSession`**: Interactive research session container.
* **`ResearchPlan`**: Execution graph record with milestones JSON, cost estimates, and latency tracking.
* **`SubagentRun`**: Individual subagent execution trace with input/output payloads, status, and latency.
* **`SteeringEvent`**: Human-in-the-loop steering actions (`pause`, `resume`, `redirect`, `skip_milestone`).
* **`ReportHistory`**: Authoritative record of completed research notes, containing structured `reportData` JSON and pre-compiled `pdfBase64`.
* **`ExtractionJob`**: Background worker state checkpoints for manual document processing.
* **`AuditLog`**: Append-only compliance log recording sign-off events, field corrections, and reviewer IP addresses.
