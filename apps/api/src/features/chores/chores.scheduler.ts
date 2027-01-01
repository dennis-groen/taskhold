import { logger } from "../../lib/logger.ts";
import { startRepeating } from "../../lib/repeating-job.ts";
import { settleEndedTrips } from "./chores.service.ts";

const INTERVAL = Temporal.Duration.from({ hours: 1 });

const choresLogger = logger.child({ component: "chores" });

export function startSettlingTrips(): () => Promise<void> {
  return startRepeating({
    every: INTERVAL,
    log: choresLogger,
    failed: "Settling ended trips failed",
    run: async () => {
      const settled = await settleEndedTrips(Temporal.Now.plainDateISO("UTC"));
      if (settled.trips > 0) choresLogger.info(settled, "Settled ended trips");
    },
  });
}
