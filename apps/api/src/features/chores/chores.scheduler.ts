import { logger } from "../../lib/logger.ts";
import { describeError } from "../../lib/wide-event.ts";
import { settleEndedTrips } from "./chores.service.ts";

const INTERVAL = Temporal.Duration.from({ hours: 1 });

const choresLogger = logger.child({ component: "chores" });

export function startSettlingTrips(): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const settled = await settleEndedTrips(Temporal.Now.plainDateISO("UTC"));
      if (settled.trips > 0) choresLogger.info(settled, "Settled ended trips");
    } catch (err) {
      choresLogger.error({ error: describeError(err) }, "Settling ended trips failed");
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void run(), INTERVAL.total("milliseconds"));
  void run();
  return () => clearInterval(timer);
}
