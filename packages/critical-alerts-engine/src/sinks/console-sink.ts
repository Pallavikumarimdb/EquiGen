import { INotificationSink, AlertNotification } from "./sink-interface.js";

export class ConsoleNotificationSink implements INotificationSink {
  name = "ConsoleNotificationSink";

  isConfigured(): boolean {
    return true;
  }

  async dispatch(alert: AlertNotification): Promise<void> {
    console.log("\n=======================================================");
    console.log(`[ALERT DISPATCHED] ${alert.severity} — ${alert.ticker}`);
    console.log(alert.formattedMessage);
    console.log("=======================================================\n");
  }
}
