/**
 * Standalone Daemon Runner for Critical Alerts Engine.
 * Run independently via:
 *   npx tsx src/standalone-runner.ts
 *
 * Configurable via environment variables:
 * - TARGET_TICKERS: Comma-separated list (e.g. "RELIANCE,TCS,HDFCBANK")
 * - WHATSAPP_API_KEY, WHATSAPP_PHONE_ID, WHATSAPP_RECIPIENT
 * - TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
 * - POLL_INTERVAL_MS (default: 60000)
 */

import { CriticalAlertsEngine } from "./engine.js";
import { BseAnnouncementsSource } from "./adapters/bse-adapter.js";
import { CompanyNewsRssSource } from "./adapters/rss-news-adapter.js";
import { ConsoleNotificationSink } from "./sinks/console-sink.js";
import { WhatsAppNotificationSink } from "./sinks/whatsapp-sink.js";
import { TelegramNotificationSink } from "./sinks/telegram-sink.js";

async function main() {
  console.log("==============================================================");
  console.log("🚀 Starting EquiGen Standalone Critical Alerts Engine Daemon");
  console.log("==============================================================");

  const targetTickers = (process.env.TARGET_TICKERS || "RELIANCE,TCS,HDFCBANK,INFY,ICICIBANK")
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  console.log(`🎯 Active Coverage Filter: [${targetTickers.join(", ")}]`);

  const sinks = [new ConsoleNotificationSink()];

  // Optional WhatsApp Sink
  if (process.env.WHATSAPP_API_KEY && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_RECIPIENT) {
    console.log("📱 Initializing WhatsApp Notification Sink...");
    sinks.push(
      new WhatsAppNotificationSink({
        provider: "meta",
        apiKey: process.env.WHATSAPP_API_KEY,
        phoneIdOrSid: process.env.WHATSAPP_PHONE_ID,
        recipients: [process.env.WHATSAPP_RECIPIENT],
      })
    );
  }

  // Optional Telegram Sink
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    console.log("💬 Initializing Telegram Notification Sink...");
    sinks.push(
      new TelegramNotificationSink({
        botToken: process.env.TELEGRAM_BOT_TOKEN,
        chatId: process.env.TELEGRAM_CHAT_ID,
      })
    );
  }

  const pollIntervalMs = process.env.POLL_INTERVAL_MS
    ? parseInt(process.env.POLL_INTERVAL_MS, 10)
    : 60_000;

  const engine = new CriticalAlertsEngine({
    sources: [new BseAnnouncementsSource(), new CompanyNewsRssSource()],
    sinks,
    filter: {
      tickers: targetTickers,
      criticalOnly: true,
      minRelevanceScore: 50,
    },
    pollIntervalMs,
  });

  // Handle graceful shutdown
  process.on("SIGINT", () => {
    console.log("\nStopping alerts engine...");
    engine.stop();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\nTerminating alerts engine...");
    engine.stop();
    process.exit(0);
  });

  engine.start();
}

main().catch((err) => {
  console.error("Fatal Daemon Error:", err);
  process.exit(1);
});
