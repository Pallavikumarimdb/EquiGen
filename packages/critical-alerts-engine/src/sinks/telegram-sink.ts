import { INotificationSink, AlertNotification } from "./sink-interface.js";

export interface TelegramSinkConfig {
  botToken: string;
  chatId: string; // e.g. '@equigen_alerts' or user/channel chat_id
}

export class TelegramNotificationSink implements INotificationSink {
  name = "TelegramNotificationSink";
  private config: TelegramSinkConfig;

  constructor(config: TelegramSinkConfig) {
    this.config = config;
  }

  isConfigured(): boolean {
    return Boolean(this.config.botToken && this.config.chatId);
  }

  async dispatch(alert: AlertNotification): Promise<void> {
    if (!this.isConfigured()) return;

    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/sendMessage`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: this.config.chatId,
          text: alert.formattedMessage,
          parse_mode: "Markdown",
          disable_web_page_preview: false,
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        console.warn(`[TelegramSink] HTTP ${res.status}: ${body}`);
      }
    } catch (err) {
      console.error("[TelegramSink] Dispatch failed:", err);
    }
  }
}
