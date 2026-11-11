# EquiGen Institutional Onboarding & Quickstart Guide
**10-Minute Guided Setup for SEBI-Registered Analysts & Boutique Research Desks**

---

## 1. Overview & Guiding Philosophy

EquiGen is the compliance-grade research workflow for Indian equity analysts: **from filing release to approved, SEBI-compliant update note in under 15 minutes**.

### Core Guiding Principles:
1. **Zero Math Hallucination:** Code performs all arithmetic, valuation discount schedules, and beat/miss calculations.
2. **Provenance Traceability:** Every financial figure links directly to a verifiable primary BSE/NSE filing page or table cell.
3. **Fail-Closed Security:** Unreported metrics remain `not_assessed`, never fabricated.
4. **SEBI RA 2014 Compliance:** Personal view certification (Reg 19(1)), conflict declarations (Reg 19(2)), and registration number checks (Reg 20) are verified prior to note export.

---

## 2. Step 1: Organization & Compliance Credentials (2 Minutes)

1. Navigate to **Dashboard -> Settings -> Organization**.
2. Input your institutional firm details:
   - **Firm Legal Name** (e.g. *Dalal & Broacha Institutional Equities*)
   - **Lead Research Analyst Name**
   - **SEBI RA Registration Number** (e.g. `INH000012345`)
   - **Compliance Email** for statutory sign-off records
   - Custom firm logo and branding palette (Slate / Emerald standard).

---

## 3. Step 2: Configure Your Coverage Universe (2 Minutes)

1. Navigate to **Coverage Companies** in the main sidebar.
2. Select **+ Add Coverage Company**.
3. Enter ticker, BSE Scrip Code, NSE Symbol, and ISIN:
   - **Industrial / Consumer Pilot Example:** `TATASTEEL` (BSE: `500470`, NSE: `TATASTEEL`, ISIN: `INE081A01020`)
   - **Banking Pilot Example:** `HDFCBANK` (BSE: `500180`, NSE: `HDFCBANK`, ISIN: `INE040A01034`)
4. EquiGen's polling adapter will immediately start monitoring BSE and NSE feeds every 2 minutes for official corporate announcements.

---

## 4. Step 3: Link Your Baseline Model, Workspace & Excel Export (3 Minutes)

1. Select your covered company and open the **Workspace** (`Workbook`, `Change Log`, and `Notes` tabs).
2. Switch between **Interactive Excel Grid** and **AI Diff Review** from the compact scrollable toolbar, toggle between `Values` and `fx` formulas, and manage multi-year model versions (`v1`, `v2`, `v3`, ...) via the version dropdown.
3. Open the embedded **Copilot** drawer to query live 5-year financials, concall transcripts, and the 5W SHA-256 audit log, or apply AI driver proposals in 1 click.
4. **Export Live-Formula Excel Workbook:**
   - Click **File -> Export (.xlsx)**.
   - The generated workbook includes Wall Street / Dalal Street standard formatting:
     - **Assumptions Sheet:** Blue editable cells (`vol_growth`, `pricing_growth`, `base_ebitda_margin`, `tax_rate`, `wacc`).
     - **3-Statement Sheets:** 100% live formula linkage referencing the Assumptions sheet.
     - **Compliance Gate:** Embedded SEBI Attestation sheet with SHA-256 cryptographic hash.
5. **Excel Round-Trip (W10-1):**
   - Edit driver assumptions in Excel offline.
   - Upload the modified file via **File -> Upload Excel** or `/api/excel/import`.
   - EquiGen validates parameter bounds, calculates the field-level diff, and instantly projects the new Target Price.

---

## 5. Step 4: Earnings Release Day Workflow (5 Minutes)

### Phase 1: Critical Exchange Alert (Minute 0 — 2)
- Within 3 minutes of the BSE/NSE filing, a high-priority alert appears with a Verified exchange badge and link to the original PDF.

### Phase 2: Variance Analysis Card (Minute 2 — 4)
- EquiGen extracts quarterly actuals (Revenue, EBITDA, PAT, EPS) and compares them against your model's estimates.
- Beat/miss verdicts are calculated with exact basis points delta and source filing anchors.

### Phase 3: What-If Rerun & Steering (Minute 4 — 7)
- Review variance highlights.
- Pre-fill the Steering Panel to test revised growth or margin assumptions.
- Execute what-if rerun to generate revised target price and implied multiple delta.

### Phase 4: Results Update Note & SEBI Sign-Off (Minute 7 — 12)
- EquiGen generates the draft **Results Update Note**:
  - Actual vs Estimate variance table.
  - Revised forecast bridge.
  - Concall intelligence and quote extraction.
  - Key catalysts and risks.
  - Pre-filled SEBI Regulation 19/20 disclosures.
- Review draft, edit narrative if desired, and click **Approve & Publish**.
- Download branded publication-ready PDF.

---

## 6. Model Context Protocol (MCP) Integration for AI Desks

If your research desk utilizes Claude Desktop, Cursor, or internal Python agents, connect EquiGen's MCP server:

```json
{
  "mcpServers": {
    "equigen": {
      "command": "npx",
      "args": ["-y", "@equigen/mcp-connector"],
      "env": {
        "EQUIGEN_API_KEY": "eq_live_your_tenant_key_here",
        "EQUIGEN_ENDPOINT": "https://app.equigen.in/api/mcp"
      }
    }
  }
}
```

### Available MCP Tools (17 Tools):
- **Deterministic Modeling & Compliance**: `valuation_engine`, `variance_check`, `compliance_check`
- **Multi-Version Workspace Lifecycle**: `workspace_list_versions`, `workspace_create_version`, `workspace_accept_version`, `workspace_reject_version`, `workspace_get_overview`
- **Interactive Spreadsheets & Pairwise Diffs**: `workspace_read_model`, `workspace_update_cell`, `workspace_compare_versions`
- **5W Audit Provenance, Evidence & Full Report Access**: `workspace_get_changelog`, `workspace_query_audit_trail` (filterable by ticker, cell, metric, version, or actor), `workspace_get_evidence_pack`, `report_get_data` (summary, financials, valuation, forensic, concall, disclosures, SWOT)
- **Workspace Environment**: `workspace_list_files`, `workspace_manage_notes`

---

## 7. Institutional Support & Diligence

For design partner assistance, API key provisioning, or compliance queries, contact `api@equigen.in` or review interactive documentation at `https://app.equigen.in/docs/api`.
