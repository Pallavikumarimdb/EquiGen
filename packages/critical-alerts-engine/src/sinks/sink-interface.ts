import type { AlertNotification, INotificationSink } from "../types.js";

export type { INotificationSink, AlertNotification };

/**
 * Formats a clean, readable text message for WhatsApp and Telegram notifications.
 */
export function formatAlertMessage(n: Omit<AlertNotification, "formattedMessage">): string {
  const icon =
    n.severity === "CRITICAL" ? "🚨 *CRITICAL ALERT*" :
    n.severity === "HIGH" ? "⚠️ *MATERIAL DISCLOSURE*" :
    "📋 *EQUITY UPDATE*";

  const lines = [
    `${icon} · *${n.ticker}*`,
    `🏢 *${n.companyName}* (${n.exchange})`,
    ``,
    `📌 *Event:* ${n.criticalCategory ? n.criticalCategory.toUpperCase().replace(/_/g, " ") : n.category}`,
    `📝 *Headline:* ${n.headline}`,
    ``,
    `💡 *Summary:* ${n.summary}`,
    `🕒 *Time:* ${new Date(n.filingTime).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
  ];

  if (n.pdfUrl) {
    lines.push(`📎 *Official Filing:* ${n.pdfUrl}`);
  }

  lines.push(`\n— _EquiGen Critical Alerts Engine_`);
  return lines.join("\n");
}
