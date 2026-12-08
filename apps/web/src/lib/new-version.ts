// A new version is switched to without asking, at a moment the person can't see it happen: when
// the app comes back to the front after a while away, before they touch anything. Glossary: "New
// version".
import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";

/** Shorter gaps are someone switching apps for a moment (copying a code), not leaving */
const AWAY_LONG_ENOUGH = Temporal.Duration.from({ minutes: 30 });

/**
 * The new version is often only found by the check that coming back starts, so it may still switch
 * when it turns up this soon after. Later than that, the person is reading.
 */
const STILL_ARRIVING = Temporal.Duration.from({ seconds: 10 });

/**
 * Whether the app may reload into a waiting new version, `sinceReturn` after it came back to the
 * front. Never while something is half done on screen: an open sheet, a field in use, or anything
 * touched since coming back waits for the next return.
 */
export function switchesOnReturn({
  hiddenFor,
  sinceReturn,
  busy,
}: {
  hiddenFor: Temporal.Duration;
  sinceReturn: Temporal.Duration;
  busy: boolean;
}): boolean {
  if (busy) return false;
  if (Temporal.Duration.compare(sinceReturn, STILL_ARRIVING) > 0) return false;
  return Temporal.Duration.compare(hiddenFor, AWAY_LONG_ENOUGH) >= 0;
}

/** What checking by hand found: switching to a new version, already on the newest, or no answer */
export type NewVersionCheck = "switching" | "latest" | "failed";

/** Checks for a new version, calling `onDownloading` once one is found and starts downloading */
type CheckNow = (onDownloading: () => void) => Promise<NewVersionCheck>;

let checkNow: CheckNow | null = null;

/**
 * Lets `checkForNewVersion` reach the service worker. Returns the way to take it back. Only
 * `NewVersionSwitch` provides it, once the service worker is registered.
 */
export function provideNewVersionCheck(check: CheckNow): () => void {
  checkNow = check;
  return () => {
    if (checkNow === check) checkNow = null;
  };
}

/**
 * Asks the server for a new version now, for someone who doesn't want to wait for the hourly check
 * (a developer checking a deploy on their phone). A new version is switched to straight away: they
 * asked, so the reload is expected. Without a service worker (a dev build) there's never a newer one.
 */
export async function checkForNewVersion(onDownloading: () => void): Promise<NewVersionCheck> {
  if (!checkNow) return "latest";
  return checkNow(onDownloading);
}

/** When this version was built, to tell versions apart; set by vite.config.ts */
const rawBuiltAt: unknown = import.meta.env.VITE_BUILT_AT;
export const BUILT_AT: string | undefined = typeof rawBuiltAt === "string" ? rawBuiltAt : undefined;

/** The build a switch by hand left from, kept across the reload so the page can say how it went */
const SWITCHED_FROM_KEY = "taskhold-switched-by-hand-from";

/** Remembers the running build just before a switch by hand reloads the page */
export function rememberSwitchByHand(): void {
  if (BUILT_AT) writeStorage(SWITCHED_FROM_KEY, BUILT_AT);
}

/**
 * How the last switch by hand went, once: "switched" when the page now runs another build, "same"
 * when the reload came back to the build it left (the phone kept the old one), null if none.
 */
export function takeSwitchByHand(): "switched" | "same" | null {
  const from = readStorage(SWITCHED_FROM_KEY);
  if (from === null) return null;
  removeStorage(SWITCHED_FROM_KEY);
  return switchOutcome(from, BUILT_AT);
}

/** Whether a reload from the build `from` came back to a different build */
export function switchOutcome(from: string, builtAt: string | undefined): "switched" | "same" {
  return from === builtAt ? "same" : "switched";
}
