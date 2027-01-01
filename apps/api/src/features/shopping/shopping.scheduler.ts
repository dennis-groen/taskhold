import { logger } from "../../lib/logger.ts";
import { pushConfigured } from "../../lib/push.ts";
import { describeError } from "../../lib/wide-event.ts";
import { tellShoppersWhatsNew } from "./shopping-trips.ts";
import { sweepPhotos } from "./shopping.service.ts";

const INTERVAL = Temporal.Duration.from({ seconds: 20 });
const SWEEP_INTERVAL = Temporal.Duration.from({ minutes: 5 });

const shoppingLogger = logger.child({ component: "shopping" });

export function startTellingShoppers(): () => Promise<void> {
  if (!pushConfigured) return async () => {};

  const stopping = new AbortController();
  let running: Promise<void> | null = null;
  const run = async () => {
    try {
      const told = await tellShoppersWhatsNew(Temporal.Now.instant(), { signal: stopping.signal });
      if (told > 0) shoppingLogger.info({ trips_told: told }, "Told shoppers what's new");
    } catch (err) {
      shoppingLogger.error({ error: describeError(err) }, "Telling shoppers what's new failed");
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

export function startSweepingPhotos(): () => void {
  const timer = setInterval(() => void sweepOnce(), SWEEP_INTERVAL.total("milliseconds"));
  void sweepOnce();
  return () => clearInterval(timer);
}

async function sweepOnce() {
  try {
    const swept = await sweepPhotos(Temporal.Now.instant());
    if (swept.count > 0) {
      shoppingLogger.info(
        { photos_swept: swept.count, photo_bytes: swept.bytes },
        "Swept photos taken off items",
      );
    }
  } catch (err) {
    shoppingLogger.error({ error: describeError(err) }, "Sweeping photos failed");
  }
}
