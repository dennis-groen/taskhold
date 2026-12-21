// The browser's side of switching to a new version: the service worker registration and the page,
// as `createVersionSwitch` (version-switch.ts) sees them. Thin on purpose: what to do and when is
// decided there, with tests.
import {
  rememberMissingPage,
  rememberSwitchByHand,
  takeMissingPage,
  type NewVersionCheck,
} from "./new-version.ts";
import {
  createVersionSwitch,
  type NewVersionWorker,
  type VersionSwitchPage,
} from "./version-switch.ts";

/** How often a download in progress is measured */
const DOWNLOAD_CHECK_INTERVAL = Temporal.Duration.from({ milliseconds: 400 });

/** The service worker behind `registration`, as switching to a new version needs it */
export function browserNewVersionWorker(registration: ServiceWorkerRegistration): NewVersionWorker {
  return {
    askForNewVersion: () => registration.update().then(() => undefined),
    downloading() {
      const installing = registration.installing;
      if (!installing) return null;
      return {
        installed: () => installs(installing),
        watch: (onPercent) => watchDownload(installing, onPercent),
      };
    },
    hasWaiting: () => registration.waiting !== null,
    takeOver(tookOver) {
      const waiting = registration.waiting;
      if (!waiting) return;
      navigator.serviceWorker.addEventListener("controllerchange", tookOver, { once: true });
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activated") tookOver();
      });
      // What the plugin's updateServiceWorker sends: the service worker skips waiting on it. (A
      // service worker's postMessage takes what to transfer second, not a target origin.)
      waiting.postMessage({ type: "SKIP_WAITING" }, []);
    },
  };
}

/** This page, as switching to a new version needs it */
export const browserVersionSwitchPage: VersionSwitchPage = {
  now: () => Temporal.Now.instant(),
  after(time, run) {
    setTimeout(run, time.total("milliseconds"));
  },
  somethingInUse,
  reload: () => window.location.reload(),
  rememberSwitchByHand,
  rememberMissingPage,
  takeMissingPage,
};

/**
 * Switches to the version that has the page being opened. It finds the service worker itself: the
 * error page replaces the layout, and `NewVersionSwitch` with it.
 */
export async function switchForMissingPage(): Promise<NewVersionCheck> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return "latest";
  const worker = browserNewVersionWorker(registration);
  return createVersionSwitch(worker, browserVersionSwitchPage).switchForMissingPage();
}

/** A sheet or dialog is open, or someone is typing: a reload would lose what they're doing */
function somethingInUse(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  const active = document.activeElement;
  return (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    (active instanceof HTMLElement && active.isContentEditable)
  );
}

/** Waits for a downloading service worker to finish: true once it's ready to take over */
function installs(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = () => {
      if (worker.state === "installing") return;
      worker.removeEventListener("statechange", settle);
      resolve(worker.state !== "redundant");
    };
    worker.addEventListener("statechange", settle);
    settle();
  });
}

/**
 * Reports how much of a downloading new version is on the device, as a percentage, until stopped.
 * Counts the files Workbox has put in Cache Storage against the list the build wrote next to the
 * service worker (vite.config.ts). Without that list (a build from before it), reports nothing.
 */
function watchDownload(worker: ServiceWorker, onPercent: (percent: number) => void): () => void {
  const stop = new AbortController();
  const { signal } = stop;
  const watch = async () => {
    const listAddress = new URL("sw-files.json", worker.scriptURL);
    const response = await fetch(listAddress, { cache: "no-store", signal });
    const files = response.ok ? readDownloadList(await response.json()) : null;
    if (!files) return;
    const progress = downloadProgress(files, worker.scriptURL);
    while (!signal.aborted) {
      const percent = progress(await precached());
      if (!signal.aborted) onPercent(percent);
      await new Promise((resolve) =>
        setTimeout(resolve, DOWNLOAD_CHECK_INTERVAL.total("milliseconds")),
      );
    }
  };
  // Measuring is extra: the download goes on without it
  void watch().catch(() => {});
  return () => stop.abort();
}

/** The address of every file Workbox has precached, whichever version it belongs to */
async function precached(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const name of await caches.keys()) {
    if (!name.startsWith("workbox-precache")) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) keys.add(request.url);
  }
  return keys;
}

/** A file the service worker downloads, as the build lists it in sw-files.json */
type DownloadFile = { url: string; revision: string | null; size: number };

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
