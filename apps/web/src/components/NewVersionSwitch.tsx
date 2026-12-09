import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import {
  downloadedPercent,
  downloadKey,
  provideNewVersionCheck,
  rememberSwitchByHand,
  readDownloadList,
  switchesOnReturn,
} from "@/lib/new-version.ts";

// An app left open for days still hears about new versions. Phones pause this timer while the app
// is in the background, so it also checks each time the app comes back to the front.
const NEW_VERSION_CHECK_INTERVAL = Temporal.Duration.from({ hours: 1 });

/**
 * Registers the service worker and moves to a new version without asking, when nobody sees it
 * happen: as the app comes back to the front after a while away (`lib/new-version.ts`). Also lets
 * the What's new page check by hand, which switches at once.
 */
export function NewVersionSwitch() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, registered) {
      if (registered) setRegistration(registered);
    },
    // The new version took over. Left to itself the plugin reloads here, also when another tab
    // switched, in front of someone reading this one: that tab waits for its own moment instead
    onNeedReload() {
      if (switching) window.location.reload();
      else takenOverElsewhere = true;
    },
  });

  useNewVersionChecks(registration);
  useSwitchOnReturn(registration, needRefresh);
  useCheckByHand(registration);

  return null;
}
/** Asks the server for a new version every hour and whenever the app comes back to the front */
function useNewVersionChecks(registration: ServiceWorkerRegistration | null) {
  useEffect(() => {
    if (!registration) return undefined;
    // Offline or the server is down: the next check will do
    const check = () => void registration.update().catch(() => {});
    const timer = setInterval(check, NEW_VERSION_CHECK_INTERVAL.total("milliseconds"));
    // An installed app is rarely reloaded: reopening it on a phone resumes the page as it was
    const checkWhenVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", checkWhenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkWhenVisible);
    };
  }, [registration]);
}

/**
 * Switches when the app comes back after a while away and nothing is in use, or when the new
 * version turns up a moment later, as long as nothing has been touched since coming back
 */
function useSwitchOnReturn(registration: ServiceWorkerRegistration | null, needRefresh: boolean) {
  const hiddenSince = useRef<Temporal.Instant | null>(null);
  // The last return to the front: when, how long it was away, and whether it's been touched since
  const lastReturn = useRef<{
    at: Temporal.Instant;
    hiddenFor: Temporal.Duration;
    touched: boolean;
  } | null>(null);

  useEffect(() => {
    const trySwitch = () => {
      const back = lastReturn.current;
      if (!registration || !needRefresh || !back) return;
      const switches = switchesOnReturn({
        hiddenFor: back.hiddenFor,
        sinceReturn: back.at.until(Temporal.Now.instant()),
        busy: back.touched || somethingInUse(),
      });
      if (switches) switchNow(registration);
    };
    const onVisibility = () => {
      const now = Temporal.Now.instant();
      if (document.visibilityState === "hidden") {
        hiddenSince.current = now;
        lastReturn.current = null;
        return;
      }
      if (!hiddenSince.current) return;
      lastReturn.current = { at: now, hiddenFor: hiddenSince.current.until(now), touched: false };
      hiddenSince.current = null;
      trySwitch();
    };
    const onTouch = () => {
      if (lastReturn.current) lastReturn.current.touched = true;
    };
    trySwitch();
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", onTouch, true);
    document.addEventListener("keydown", onTouch, true);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", onTouch, true);
      document.removeEventListener("keydown", onTouch, true);
    };
  }, [registration, needRefresh]);
}

/**
 * Lets the What's new page ask for a new version now. Answers once the new version has downloaded
 * (or failed to), so the page never says it's switching to one that won't come, then switches.
 */
function useCheckByHand(registration: ServiceWorkerRegistration | null) {
  useEffect(() => {
    if (!registration) return undefined;
    return provideNewVersionCheck(async (onDownloading) => {
      // Phones can leave either step hanging (no connection, a server that never answers)
      const asked = registration.update().then(() => true);
      if ((await withinTime(asked, ASKING_TIME)) !== true) return "failed";
      const installing = registration.installing;
      if (installing) {
        onDownloading(null);
        const stopWatching = watchDownload(installing, onDownloading);
        const installed = await withinTime(installs(installing), DOWNLOADING_TIME);
        stopWatching();
        if (installed !== true) return "failed";
      }
      if (!registration.waiting) return "latest";
      // Their own choice, so the page reloads in front of them. No need to wait for the plugin to
      // notice the new version too: on some phones it never does, and the page would stay stuck
      rememberSwitchByHand();
      switchNow(registration);
      return "switching";
    });
  }, [registration]);
}

/** How long asking the server for a new version may take before checking by hand gives up */
const ASKING_TIME = Temporal.Duration.from({ seconds: 20 });
/** How long downloading a new version may take on a slow connection */
const DOWNLOADING_TIME = Temporal.Duration.from({ minutes: 2 });
/** How often a download in progress is measured */
const DOWNLOAD_CHECK_INTERVAL = Temporal.Duration.from({ milliseconds: 400 });
/** How long a switch waits for the new version to take over before reloading regardless */
const TAKING_OVER_TIME = Temporal.Duration.from({ seconds: 4 });

/** What `promise` settled to, "failed" if it threw, or "too-slow" if `time` passed first */
function withinTime<T>(
  promise: Promise<T>,
  time: Temporal.Duration,
): Promise<T | "failed" | "too-slow"> {
  return Promise.race([
    promise.catch(() => "failed" as const),
    new Promise<"too-slow">((resolve) =>
      setTimeout(() => resolve("too-slow"), time.total("milliseconds")),
    ),
  ]);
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
    const listed = new URL("sw-files.json", worker.scriptURL);
    const response = await fetch(listed, { cache: "no-store", signal });
    const files = response.ok ? readDownloadList(await response.json()) : null;
    if (!files) return;
    const keyed = files.map((file) => ({
      key: downloadKey(file, worker.scriptURL),
      size: file.size,
    }));
    // What the device didn't have when the download started: the rest is unchanged
    let toDownload: typeof keyed | null = null;
    while (!signal.aborted) {
      const cached = await precached();
      toDownload ??= keyed.filter((file) => !cached.has(file.key));
      if (!signal.aborted) onPercent(downloadedPercent(toDownload, cached));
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

/** This tab asked to switch, and reloads once the new version takes over */
let switching = false;
/** Another tab switched: the new version already runs this tab's service worker */
let takenOverElsewhere = false;

/**
 * Reloads into the waiting new version, once however many reasons ask for it. Tells it to take
 * over, and reloads as soon as it has, or after a few seconds regardless: some phones never say it
 * took over, and a switch that never reloads leaves the app stuck.
 */
function switchNow(registration: ServiceWorkerRegistration) {
  if (switching) return;
  switching = true;
  const waiting = registration.waiting;
  if (takenOverElsewhere || !waiting) {
    window.location.reload();
    return;
  }
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener("controllerchange", reload, { once: true });
  waiting.addEventListener("statechange", () => {
    if (waiting.state === "activated") reload();
  });
  setTimeout(reload, TAKING_OVER_TIME.total("milliseconds"));
  // What the plugin's updateServiceWorker sends: the service worker skips waiting on it. (A service
  // worker's postMessage takes what to transfer second, not a target origin.)
  waiting.postMessage({ type: "SKIP_WAITING" }, []);
}
