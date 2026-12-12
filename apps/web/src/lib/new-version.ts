// Checking for a new version by hand and how it went, for the What's new page. When a new version
// is switched to is decided in version-switch.ts. Glossary: "New version".
import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";

/** What checking by hand found: switching to a new version, already on the newest, or no answer */
export type NewVersionCheck = "switching" | "latest" | "failed";

/**
 * How far a new version's download is, as a whole percentage: null while that can't be told yet,
 * or ever (a build without sw-files.json)
 */
type OnDownload = (percent: number | null) => void;

/** Checks for a new version, calling `onDownload` as one downloads */
type CheckNow = (onDownload: OnDownload) => Promise<NewVersionCheck>;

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
export async function checkForNewVersion(onDownload: OnDownload): Promise<NewVersionCheck> {
  if (!checkNow) return "latest";
  return checkNow(onDownload);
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
