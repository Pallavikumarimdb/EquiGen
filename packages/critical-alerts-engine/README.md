# @equigen/critical-alerts-engine

A standalone, re-usable, and decoupled **Critical Alerts Engine & Real-Time Corporate Disclosures Feed** for Indian listed equities (BSE / NSE).

Designed specifically for **Equity Research Analysts**, wealth managers, and institutional funds:
- **Analyst-Targeted Filtering**: Monitors *only* the specific companies the analyst chooses to model, completely ignoring irrelevant noise across the 5,000+ listed equities.
- **Deterministic Classification**: Instantly flags material red-flag disclosures with zero LLM hallucination:
  - 🚨 **Statutory Auditor Resignations & Adverse Opinions**
  - 👔 **Leadership Exits (CEO / CFO / MD / KMP)**
  - 📉 **Credit Rating Downgrades & Negative Watches**
  - ⚖️ **SEBI / RBI Regulatory Enforcement & Penalties**
  - 💼 **M&A, Demergers & Open Offers**
  - 🔒 **Promoter Pledge Invocations & Block Sales**
  - 💰 **Capital Raises (QIP, Rights Issues)**
  - 📊 **Earnings Results & Guidance Shifts**
- **Pluggable Multi-Channel Delivery (Observer Sinks)**:
  - 🌐 **Web Dashboard (SSE / WebSocket)**
  - 📱 **WhatsApp Bot (Meta WhatsApp Cloud API / Twilio)**
  - 💬 **Telegram Channels / Bots**
  - 🔗 **Webhooks (Slack, Zapier, Custom Endpoints)**

---

## Architecture

```mermaid
flowchart TD
    A[BSE / NSE / RSS Sources] --> B[CriticalAlertsEngine]
    B --> C{Analyst Coverage Filter}
    C -- Matched Modeled Company --> D[Deterministic Classifier]
    C -- Unrelated Company --> Dropped[Ignored / Dropped]
    D --> E[Relevance Scorer: 0-100]
    E --> F[SHA-256 Deduplication]
    F --> G[Multi-Channel Sinks]
    G --> H[WhatsApp Bot]
    G --> I[Telegram Bot]
    G --> J[Dashboard SSE Stream]
    G --> K[Webhooks / Slack]
```

---

## 1. Embedded Usage (Inside EquiGen Web App)

```typescript
import { CriticalAlertsEngine, EventBusSink } from "@equigen/critical-alerts-engine";

const engine = new CriticalAlertsEngine({
  filter: {
    // Restrict strictly to the company the analyst has chosen to model:
    tickers: ["RELIANCE"],
    criticalOnly: true,
  },
  sinks: [
    new EventBusSink((event) => {
      // Pushes directly to the analyst's dashboard in real-time
      marketEventBus.emitEvent(event);
    }),
  ],
});

// Run cycle
await engine.pollAndDispatch();
```

---

## 2. Standalone Daemon Usage (WhatsApp & Telegram Bot)

You can run this engine as a standalone microservice 24/7 without running Next.js or React:

```bash
# Set your environment variables
export TARGET_TICKERS="RELIANCE,TCS,HDFCBANK"
export WHATSAPP_API_KEY="your-meta-access-token"
export WHATSAPP_PHONE_ID="your-meta-phone-id"
export WHATSAPP_RECIPIENT="+919876543210"
export TELEGRAM_BOT_TOKEN="your-telegram-token"
export TELEGRAM_CHAT_ID="@your_channel"
export POLL_INTERVAL_MS="60000"

# Run standalone daemon
npx tsx src/standalone-runner.ts
```

---

## 3. WhatsApp Message Format Sample

```
🚨 *CRITICAL ALERT* · *RELIANCE*
🏢 *Reliance Industries Ltd.* (BSE)

📌 *Event:* AUDITOR RESIGNATION
📝 *Headline:* Resignation of Statutory Auditor M/s XYZ & Co.
💡 *Summary:* Statutory auditor resignation or adverse audit opinion detected.
🕒 *Time:* 24/10/2026, 05:30 PM IST
📎 *Official Filing:* https://www.bseindia.com/xml-data/corpfiling/AttachLive/...

— _EquiGen Critical Alerts Engine_
```
