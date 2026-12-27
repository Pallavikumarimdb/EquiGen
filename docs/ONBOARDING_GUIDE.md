# EquiGen Quickstart Guide (Design Partner Preview)

**Early MVP**

> [!CAUTION]
> EquiGen is an early-stage MVP. We are not SEBI-registered and cannot guarantee data integrity, regulatory compliance, or uptime. This guide describes how to use the tool for research drafting workflows. Do not use it as a substitute for formal compliance processes or statutory filings.

---

## 1. What You Can Do with EquiGen

EquiGen helps equity research analysts draft faster by:

1. **Ingesting public BSE/NSE filings** — Pulls quarterly results, investor presentations, and material event PDFs from exchange feeds.
2. **Running deterministic financial models** — Arithmetic, DCF, and 3-statement models are computed by code, not by an LLM.
3. **Drafting research notes** — AI generates a structured draft for analyst review and editing.
4. **Tracking model changes** — A local change log records who changed what and why.

> [!IMPORTANT]
> All outputs are **drafts** that require analyst review before use. The tool does not autonomously publish or distribute research. Any SEBI RA registration number you enter is stored locally for display in draft documents only — we do not verify it with SEBI.

---

## 2. Step 1: Set Up Your Profile (2 Minutes)

1. Navigate to **Settings & API Keys** in the sidebar to configure your LLM key (Groq, OpenRouter, Anthropic, OpenAI, Gemini, or local Ollama) and optional Financial Data Provider keys.
2. Navigate to **Dashboard → Settings → Profile** to enter your analyst details:
   - **Your Name** and work email
   - **Organization Name** (e.g. your firm or desk name)
   - **SEBI RA Registration Number** *(optional — for display on draft notes only; not verified)*
   - Custom logo *(optional)*

---

## 3. Step 2: Add a Company to Cover

1. Navigate to **Coverage Companies** in the sidebar.
2. Click **+ Add Coverage Company**.
3. Enter ticker, BSE Scrip Code, NSE Symbol, and ISIN.
   - Example: `TATASTEEL` (BSE: `500470`, NSE: `TATASTEEL`, ISIN: `INE081A01020`)
4. EquiGen will begin polling BSE/NSE public announcement feeds for filings.

- **Autonomous Agent Recovery**: If you stop, pause, or refresh during an autonomous research run, the run remains in your Coverage Universe history and can be **Resumed from Checkpoint** or **Replayed from Start** directly from the sidebar or Agent view.

> [!NOTE]
> Filing ingestion depends on public exchange endpoint availability. There may be delays or gaps. Do not rely on this as your sole source of filing alerts.

---

## 4. Step 3: Set Up Your Model & Export

1. Open a covered company and go to the **Workspace** tab.
2. Use the spreadsheet grid to review and edit model assumptions.
3. **Export to Excel:**
   - Click **File → Export (.xlsx)**
   - The workbook includes live formulas with an Assumptions sheet and 3-Statement sheets.
   - A "Disclosures" tab will pre-fill with your stored profile details for draft use.

> [!WARNING]
> Exported files carry a draft watermark. They are not SEBI-certified documents. Any attestation section is a **template** — the analyst is responsible for reviewing, editing, and ensuring any published note meets their firm's own compliance requirements.

---

## 5. Step 4: Earnings Day Workflow

### Phase 1: Filing Alert (Minute 0–2)
- When a BSE/NSE filing is ingested, an alert appears with a link to the original PDF.

### Phase 2: Variance Analysis (Minute 2–4)
- EquiGen extracts quarterly actuals and compares them against your model estimates.
- Beat/miss calculations use deterministic math. Source anchors link back to the filing PDF.

### Phase 3: What-If Rerun (Minute 4–7)
- Adjust growth or margin assumptions.
- Run revised target price and implied multiple calculations.

### Phase 4: Draft Results Update Note (Minute 7–15)
- EquiGen generates a draft update note with:
  - Variance table
  - Revised forecast bridge
  - Key catalysts and risks
  - Disclosure templates (pre-filled from your profile)
- Review the draft carefully. Edit as needed. Download as PDF for internal use.

> [!IMPORTANT]
> The draft note is a **starting point**, not a finished, SEBI-compliant research publication. Your firm's own review, compliance, and sign-off processes apply before any external distribution.

---

## 6. MCP Integration (AI Desks)

If your team uses Claude Desktop, Cursor, or internal Python agents:

```json
{
  "mcpServers": {
    "equigen": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:3000/api/mcp"],
      "env": {
        "EQUIGEN_API_KEY": "eq_your_org_api_key_optional_on_local_desktop"
      }
    }
  }
}
```
*(Replace `http://localhost:3000/api/mcp` with your hosted EquiGen URL when connecting to a cloud deployment.)*

**Available MCP Tools:**
- Modeling: `valuation_engine`, `variance_check`
- Workspace: `workspace_list_versions`, `workspace_create_version`, `workspace_read_model`, `workspace_update_cell`
- Audit: `workspace_get_changelog`, `workspace_get_evidence_pack`, `report_get_data`
- Notes: `workspace_manage_notes`

---

## 7. Support

For questions or design partner feedback, contact `api@equigen.in`.

> [!NOTE]
> This is an early MVP run by a one-person team. Response times may vary. We appreciate your patience and feedback.
