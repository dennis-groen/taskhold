import { logger } from "../../lib/logger.ts";
import { pushConfigured } from "../../lib/push.ts";
import { startRepeating } from "../../lib/repeating-job.ts";
import { sendDueReminders } from "./reminders.service.ts";

const INTERVAL = Temporal.Duration.from({ minutes: 1 });

const remindersLogger = logger.child({ component: "reminders" });

export function startReminders(): () => Promise<void> {
  if (!pushConfigured) {
    remindersLogger.info("VAPID keys aren't set, so chore reminders are off");
    return async () => {};
  }

  return startRepeating({
    every: INTERVAL,
    log: remindersLogger,
    failed: "Sending chore reminders failed",
    run: async (signal) => {
      const started = performance.now();
      const result = await sendDueReminders(Temporal.Now.instant(), { signal });
      if (result.people > 0) {
        remindersLogger.info(
          { ...result, duration_ms: Math.round(performance.now() - started) },
          "Sent chore reminders",
        );
      }
    },
  });
}
