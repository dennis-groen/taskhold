import { logger } from "../../lib/logger.ts";
import { pushConfigured } from "../../lib/push.ts";
import { describeError } from "../../lib/wide-event.ts";
import { sendDueReminders } from "./reminders.service.ts";

const INTERVAL = Temporal.Duration.from({ minutes: 1 });

const remindersLogger = logger.child({ component: "reminders" });

export function startReminders(): () => Promise<void> {
  if (!pushConfigured) {
    remindersLogger.info("VAPID keys aren't set, so chore reminders are off");
    return async () => {};
  }

  const stopping = new AbortController();
  let running: Promise<void> | null = null;
  const run = async () => {
    const started = performance.now();
    try {
      const result = await sendDueReminders(Temporal.Now.instant(), { signal: stopping.signal });
      if (result.people > 0) {
        remindersLogger.info(
          { ...result, duration_ms: Math.round(performance.now() - started) },
          "Sent chore reminders",
        );
      }
    } catch (err) {
      remindersLogger.error({ error: describeError(err) }, "Sending chore reminders failed");
    }
  };
  const runUnlessRunning = () => {
    running ??= run().finally(() => {
      running = null;
    });
  };

  const timer = setInterval(runUnlessRunning, INTERVAL.total("milliseconds"));
  runUnlessRunning();
  return async () => {
    clearInterval(timer);
    stopping.abort();
    await running;
  };
}
