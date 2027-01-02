import { env } from "../../env.ts";
import { logger } from "../../lib/logger.ts";
import { startRepeating } from "../../lib/repeating-job.ts";
import { removeExpiredDemos } from "./demo.service.ts";

const INTERVAL = Temporal.Duration.from({ minutes: 10 });

const demoLogger = logger.child({ component: "demo" });

export function startDemoCleanup(): () => Promise<void> {
  if (!env.DEMO_MODE) return async () => {};

  return startRepeating({
    every: INTERVAL,
    log: demoLogger,
    failed: "Deleting expired demos failed",
    run: async () => {
      const removed = await removeExpiredDemos(Temporal.Now.instant());
      if (removed.households > 0 || removed.accounts > 0) {
        demoLogger.info(removed, "Deleted expired demos");
      }
    },
  });
}
