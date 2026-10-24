import { INotificationSink, AlertNotification } from "./sink-interface.js";

export interface WhatsAppSinkConfig {
  provider: "meta" | "twilio" | "custom_webhook";
  /** Meta WhatsApp Cloud API access token or Twilio auth token */
  apiKey?: string;
  /** Meta Phone Number ID or Twilio Account SID */
  phoneIdOrSid?: string;
  /** Sender phone number (e.g. 'whatsapp:+14155238886') */
  fromNumber?: string;
  /** Target analyst recipient phone numbers (e.g. ['+919876543210']) */
  recipients: string[];
  /** Optional custom webhook URL if using an intermediary provider (Gupshup / Wati) */
  webhookUrl?: string;
}

/**
 * WhatsApp Notification Sink:
 * Automatically formats and delivers urgent company-specific material alerts
 * directly to the research analyst's WhatsApp.
 */
export class WhatsAppNotificationSink implements INotificationSink {
  name = "WhatsAppNotificationSink";
  private config: WhatsAppSinkConfig;

  constructor(config: WhatsAppSinkConfig) {
    this.config = config;
  }

  isConfigured(): boolean {
    if (this.config.recipients.length === 0) return false;
    if (this.config.provider === "meta") {
      return Boolean(this.config.apiKey && this.config.phoneIdOrSid);
    }
    if (this.config.provider === "twilio") {
      return Boolean(this.config.apiKey && this.config.phoneIdOrSid && this.config.fromNumber);
    }
    if (this.config.provider === "custom_webhook") {
      return Boolean(this.config.webhookUrl);
    }
    return false;
  }

  async dispatch(alert: AlertNotification): Promise<void> {
    if (!this.isConfigured()) {
      console.warn(`[WhatsAppSink] Skipping dispatch for ${alert.ticker}: sink not fully configured.`);
      return;
    }

    const message = alert.formattedMessage;

    for (const recipient of this.config.recipients) {
      try {
        if (this.config.provider === "meta") {
          await this.sendViaMeta(recipient, message);
        } else if (this.config.provider === "twilio") {
          await this.sendViaTwilio(recipient, message);
        } else if (this.config.provider === "custom_webhook" && this.config.webhookUrl) {
          await this.sendViaWebhook(this.config.webhookUrl, recipient, alert);
        }
      } catch (err) {
        console.error(`[WhatsAppSink] Failed to send WhatsApp alert to ${recipient}:`, err instanceof Error ? err.message : String(err));
      }
    }
  }

  private async sendViaMeta(to: string, text: string): Promise<void> {
    const cleanTo = to.replace(/\D/g, "");
    const url = `https://graph.facebook.com/v19.0/${this.config.phoneIdOrSid}/messages`;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: "text",
        text: { body: text },
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Meta WhatsApp API returned HTTP ${res.status}: ${body}`);
    }
  }

  private async sendViaTwilio(to: string, text: string): Promise<void> {
    const auth = Buffer.from(`${this.config.phoneIdOrSid}:${this.config.apiKey}`).toString("base64");
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.config.phoneIdOrSid}/Messages.json`;

    const formattedTo = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
    const formattedFrom = this.config.fromNumber?.startsWith("whatsapp:") ? this.config.fromNumber : `whatsapp:${this.config.fromNumber}`;

    const params = new URLSearchParams();
    params.append("To", formattedTo);
    params.append("From", formattedFrom);
    params.append("Body", text);

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Twilio API returned HTTP ${res.status}: ${body}`);
    }
  }

  private async sendViaWebhook(url: string, to: string, alert: AlertNotification): Promise<void> {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, alert, message: alert.formattedMessage }),
    });
  }
}
