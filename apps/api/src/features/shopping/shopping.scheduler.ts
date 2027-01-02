import { logger } from "../../lib/logger.ts";
import { pushConfigured } from "../../lib/push.ts";
import { startRepeating } from "../../lib/repeating-job.ts";
import { tellShoppersWhatsNew } from "./shopping-trips.ts";
import { sweepPhotos } from "./shopping.service.ts";

const INTERVAL = Temporal.Duration.from({ seconds: 20 });
const SWEEP_INTERVAL = Temporal.Duration.from({ minutes: 5 });

const shoppingLogger = logger.child({ component: "shopping" });

export function startTellingShoppers(): () => Promise<void> {
  if (!pushConfigured) return async () => {};

  return startRepeating({
    every: INTERVAL,
    log: shoppingLogger,
    failed: "Telling shoppers what's new failed",
    run: async (signal) => {
      const told = await tellShoppersWhatsNew(Temporal.Now.instant(), { signal });
      if (told > 0) shoppingLogger.info({ trips_told: told }, "Told shoppers what's new");
    },
  });
}

export function startSweepingPhotos(): () => Promise<void> {
  return startRepeating({
    every: SWEEP_INTERVAL,
    log: shoppingLogger,
    failed: "Sweeping photos failed",
    run: async () => {
      const swept = await sweepPhotos(Temporal.Now.instant());
      if (swept.count > 0) {
        shoppingLogger.info(
          { photos_swept: swept.count, photo_bytes: swept.bytes },
          "Swept photos taken off items",
        );
      }
    },
  });
}
