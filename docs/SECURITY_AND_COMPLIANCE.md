# EquiGen — Security & Operational Notes (MVP)

**Document Classification:** Internal Working Document — Design Partner Preview  
**Version:** MVP (Pre-Commercial)  
**Status:** ⚠️ Early-stage, one-person team. This document describes design intent and in-progress features, not certified or audited capabilities.  
**Applicable Jurisdictions:** Republic of India (target market)

> [!CAUTION]
> EquiGen is an **early MVP** operated by a one-person team. We are **not** SEBI-registered, **not** SOC2/ISO27001 certified, and cannot guarantee data integrity, uptime, or regulatory compliance at this stage. Do **not** rely on this platform for real institutional publishing, compliance sign-off, or statutory reporting until these capabilities are formally verified.

---

## 1. What EquiGen Is (and Isn't)

EquiGen is an **AI-assisted research drafting tool** aimed at helping equity analysts draft and structure research notes faster.

**What it does today:**
- Ingests public BSE/NSE statutory filings (Reg 30/33) for context
- Runs deterministic arithmetic engines for financial modeling
- Generates draft research notes for analyst review
- Records a local change log with user-supplied details

**What it does NOT do (yet):**
- It is **not** a certified SEBI compliance system
- It does **not** legally verify SEBI RA registration numbers with SEBI
- It does **not** guarantee cryptographic immutability — the hash chain is a best-effort audit trail, not a court-admissible ledger
- It does **not** have enterprise-grade data isolation or guaranteed data integrity
- It has **not** been audited by any regulatory body or third-party security firm

---

## 2. Architecture Design Intent

The platform is designed with an analyst-in-the-loop philosophy:

```
           ┌────────────────────────────────────┐
           │         RESEARCH ANALYST           │
           │   (Human authority — required)     │
           └───────────────┬────────────────────┘
                           │
                   Review & Approval
                           │
                           ▼
 ┌─────────────────┐   ┌──────────────────────────┐
 │  Filing Ingest  │──▶│  Draft Generation Engine │
 │  (BSE/NSE PDFs) │   │  (AI + deterministic math│
 └─────────────────┘   └──────────────────────────┘
```

All target prices, recommendations, and research outputs require **explicit human analyst review** before use. The system will not autonomously publish or distribute research.

---

## 3. Data Handling (MVP Reality)

| Dimension | Current Status |
| :--- | :--- |
| **Data Residency** | Hosted on cloud infrastructure (target: India region). Not formally DPDP Act 2023 certified yet. |
| **Tenant Isolation** | Basic logical separation via org-scoped database rows. Not independently audited. |
| **LLM Inference** | Calls third-party AI APIs (Anthropic, Groq, OpenAI). No ZDR agreements in place for MVP. |
| **Encryption at Rest** | Standard cloud provider defaults. No customer-managed key (BYOK) in MVP. |
| **Encryption in Transit** | TLS 1.3 via standard deployment. |

> [!WARNING]
> Do not upload material non-public information (MNPI), client PII, or confidential trading data to the MVP. Treat it as a research drafting sandbox only.

---

## 4. Market Data Usage

EquiGen ingests public statutory corporate filings from BSE/NSE (Regulation 30/33 of SEBI LODR 2015). These are legally mandated public disclosures. We do not redistribute real-time tick data or order books.

For the MVP pilot phase, data is sourced via respectful polling of public exchange endpoints. A commercial data vendor partnership is planned for scale.

---

## 5. Audit Trail (Best-Effort)

The platform records a local change log for model edits with the following fields: who changed what, when, and a stated rationale. A SHA-256 hash is computed over each record for tamper-evidence at the application level.

> [!NOTE]
> This is a **best-effort** audit trail built into the application layer. It has not been validated by any external auditor and should not be presented as a legally admissible compliance record.

---

## 6. Demo & Disclaimer Language

All publicly accessible demos and sandbox outputs must be treated as:

> *"FOR ILLUSTRATIVE & RESEARCH WORKFLOW DEMONSTRATION ONLY. This is an MVP tool operated by an early-stage startup. Outputs do not constitute investment advice, registered research, or SEBI-compliant publications. All models represent test workflows only."*

---

## 7. Planned (Not Yet Available)

The following are **roadmap items**, not current capabilities:

- SOC2 / ISO27001 certification
- Formal DPDP Act compliance review
- ZDR agreements with LLM API providers
- Independent cryptographic audit of the hash chain
- Formal SEBI regulatory guidance on AI-assisted research tools
- Enterprise VPC / air-gapped deployment option

---

## 8. Contact

Design partner queries and security reports: `api@equigen.in`

> [!NOTE]
> There is no dedicated compliance or legal team at this stage. We are a one-person operation. Please set expectations accordingly when evaluating this platform.
