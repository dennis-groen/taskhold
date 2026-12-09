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

/** A file the service worker downloads, as the build lists it in sw-files.json */
export type DownloadFile = { url: string; revision: string | null; size: number };

/** sw-files.json as the build wrote it, or null if it isn't that (a list this app can't read) */
export function readDownloadList(value: unknown): DownloadFile[] | null {
  if (!Array.isArray(value)) return null;
  const files: DownloadFile[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) return null;
    if (!("url" in item && "revision" in item && "size" in item)) return null;
    const { url, revision, size } = item;
    if (typeof url !== "string" || typeof size !== "number") return null;
    if (revision !== null && typeof revision !== "string") return null;
    files.push({ url, revision, size });
  }
  return files;
}

/**
 * Measures a new version's download from snapshots of what Cache Storage holds, each turned into a
 * whole percentage by size. The first snapshot decides what has to download: Workbox skips the
 * files the device already has, and most of a new version usually hasn't changed. `base` is the
 * service worker's own address, which the files' are relative to.
 */
export function downloadProgress(
  files: readonly DownloadFile[],
  base: string,
): (cached: ReadonlySet<string>) => number {
  const keyed = files.map((file) => ({ key: cacheKey(file, base), size: file.size }));
  let toDownload: typeof keyed | null = null;
  return (cached) => {
    toDownload ??= keyed.filter((file) => !cached.has(file.key));
    const total = toDownload.reduce((sum, file) => sum + file.size, 0);
    if (total === 0) return 100;
    const done = toDownload.reduce((sum, file) => sum + (cached.has(file.key) ? file.size : 0), 0);
    // Rounded down, so it says 100% only once everything is there
    return Math.floor((done / total) * 100);
  };
}

/**
 * The address a file is kept under in Cache Storage, the way Workbox's precaching keys it: files
 * whose name doesn't change with their content carry their revision
 */
function cacheKey(file: DownloadFile, base: string): string {
  const key = new URL(file.url, base);
  if (file.revision !== null) key.searchParams.set("__WB_REVISION__", file.revision);
  return key.href;
}
