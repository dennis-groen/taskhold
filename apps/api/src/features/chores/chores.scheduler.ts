// Writes the due dates finished trips held into their chores, and forgets the trips: checks every
// hour (chores.service.ts: settleEndedTrips). Nobody sees it happen; it only keeps finished trips
// from piling up.
import { logger } from "../../lib/logger.ts";
import { describeError } from "../../lib/wide-event.ts";
import { settleEndedTrips } from "./chores.service.ts";

const INTERVAL = Temporal.Duration.from({ hours: 1 });

const choresLogger = logger.child({ component: "chores" });

/** Starts settling ended trips. Returns the function that stops it. */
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
