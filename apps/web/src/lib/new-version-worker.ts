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

const DOWNLOAD_CHECK_INTERVAL = Temporal.Duration.from({ milliseconds: 400 });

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
      waiting.postMessage({ type: "SKIP_WAITING" }, []);
    },
  };
}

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

export async function switchForMissingPage(): Promise<NewVersionCheck> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return "latest";
  const worker = browserNewVersionWorker(registration);
  return createVersionSwitch(worker, browserVersionSwitchPage).switchForMissingPage();
}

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
  void watch().catch(() => {});
  return () => stop.abort();
}

async function precached(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const name of await caches.keys()) {
    if (!name.startsWith("workbox-precache")) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) keys.add(request.url);
  }
  return keys;
}

type DownloadFile = { url: string; revision: string | null; size: number };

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
    return Math.floor((done / total) * 100);
  };
}

function cacheKey(file: DownloadFile, base: string): string {
  const key = new URL(file.url, base);
  if (file.revision !== null) key.searchParams.set("__WB_REVISION__", file.revision);
  return key.href;
}
