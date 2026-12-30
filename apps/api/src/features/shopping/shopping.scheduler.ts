import { logger } from "../../lib/logger.ts";
import { pushConfigured } from "../../lib/push.ts";
import { describeError } from "../../lib/wide-event.ts";
import { tellShoppersWhatsNew } from "./shopping-trips.ts";
import { sweepPhotos } from "./shopping.service.ts";

const INTERVAL = Temporal.Duration.from({ seconds: 20 });
const SWEEP_INTERVAL = Temporal.Duration.from({ minutes: 5 });

const shoppingLogger = logger.child({ component: "shopping" });

export function startTellingShoppers(): () => void {
  if (!pushConfigured) return () => {};

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const told = await tellShoppersWhatsNew(Temporal.Now.instant());
      if (told > 0) shoppingLogger.info({ trips_told: told }, "Told shoppers what's new");
    } catch (err) {
      shoppingLogger.error({ error: describeError(err) }, "Telling shoppers what's new failed");
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void run(), INTERVAL.total("milliseconds"));
  void run();
  return () => clearInterval(timer);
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
