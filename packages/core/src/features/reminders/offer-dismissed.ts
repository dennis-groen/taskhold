import { readStorage, writeStorage } from "../../lib/device-storage.ts";

const DISMISSED_KEY = "taskhold-reminder-offer-dismissed";

export function offerDismissed(): boolean {
  return readStorage(DISMISSED_KEY) !== null;
}

export function dismissOffer(): void {
  writeStorage(DISMISSED_KEY, "yes");
}
