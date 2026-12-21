// A new version is switched to without asking, at a moment the person can't see it happen: when
// the app comes back to the front after a while away, before they touch anything. Checking by hand
// on the What's new page switches at once, and so does a page whose file the server no longer has.
// Glossary: "New version".
import type { NewVersionCheck } from "./new-version.ts";

/**
 * What switching needs from the service worker. The browser implements it in
 * `new-version-worker.ts`; tests use a fake.
 */
export type NewVersionWorker = {
  /** Asks the server for a new version; may never settle */
  askForNewVersion(): Promise<void>;
  /** A version downloading now, or null */
  downloading(): {
    /** True once it's ready to take over, false if it was thrown away */
    installed(): Promise<boolean>;
    /** Reports how much has downloaded, as a whole percentage, until the returned stop is called */
    watch(onPercent: (percent: number) => void): () => void;
  } | null;
  /** A downloaded version is waiting to take over */
  hasWaiting(): boolean;
  /** Tells the waiting version to take over; calls `tookOver` when it says it has */
  takeOver(tookOver: () => void): void;
};

/** What switching needs from the page around it */
export type VersionSwitchPage = {
  now(): Temporal.Instant;
  /** Runs `run` once `time` has passed */
  after(time: Temporal.Duration, run: () => void): void;
  /** A sheet or dialog is open, or someone is typing: a reload would lose what they're doing */
  somethingInUse(): boolean;
  reload(): void;
  /** Keeps the running build across the reload, so the page can say how a switch by hand went */
  rememberSwitchByHand(): void;
  /** Notes that the running build switches for a missing page; false if this device can't keep it */
  rememberMissingPage(): boolean;
  /** Whether the running build already switched for a missing page. Forgets it, so it's told once */
  takeMissingPage(): boolean;
};

export type VersionSwitch = ReturnType<typeof createVersionSwitch>;

/** Shorter gaps are someone switching apps for a moment (copying a code), not leaving */
const AWAY_LONG_ENOUGH = Temporal.Duration.from({ minutes: 30 });
/**
 * The new version is often only found by the check that coming back starts, so it may still switch
 * when it turns up this soon after. Later than that, the person is reading.
 */
const STILL_ARRIVING = Temporal.Duration.from({ seconds: 10 });
/** How long asking the server for a new version may take before checking by hand gives up */
const ASKING_TIME = Temporal.Duration.from({ seconds: 20 });
/** How long downloading a new version may take on a slow connection */
const DOWNLOADING_TIME = Temporal.Duration.from({ minutes: 2 });
/** How long a switch waits for the new version to take over before reloading regardless */
const TAKING_OVER_TIME = Temporal.Duration.from({ seconds: 4 });

/**
 * Decides when this page moves to a new version, from the events the page passes it: going to the
 * background and back, a touch, a new version waiting, the new version taking over, and checking by
 * hand. One per page.
 */
export function createVersionSwitch(worker: NewVersionWorker, page: VersionSwitchPage) {
  let hiddenSince: Temporal.Instant | null = null;
  /** The last return to the front: when, how long it was away, and whether it's been touched since */
  let lastReturn: {
    at: Temporal.Instant;
    hiddenFor: Temporal.Duration;
    touched: boolean;
  } | null = null;
  /** The plugin found a downloaded new version waiting */
  let newVersionWaits = false;
  /** This page asked to switch, and reloads once the new version takes over */
  let switching = false;
  /** Another tab switched: the new version already runs this page's service worker */
  let takenOverElsewhere = false;
  let reloaded = false;

  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    page.reload();
  };

  /**
   * Reloads into the waiting new version, once however many reasons ask for it. Tells it to take
   * over, and reloads as soon as it has, or after a few seconds regardless: some phones never say
   * it took over, and a switch that never reloads leaves the app stuck.
   */
  const switchNow = () => {
    if (switching) return;
    switching = true;
    if (takenOverElsewhere || !worker.hasWaiting()) {
      reload();
      return;
    }
    page.after(TAKING_OVER_TIME, reload);
    worker.takeOver(reload);
  };

  /**
   * Switches on a return after a while away, or when the new version turns up a moment later. Never
   * while something is half done on screen: an open sheet, a field in use, or anything touched
   * since coming back waits for the next return.
   */
  const trySwitch = () => {
    const back = lastReturn;
    if (!newVersionWaits || !back) return;
    if (back.touched || page.somethingInUse()) return;
    const sinceReturn = back.at.until(page.now());
    if (Temporal.Duration.compare(sinceReturn, STILL_ARRIVING) > 0) return;
    if (Temporal.Duration.compare(back.hiddenFor, AWAY_LONG_ENOUGH) < 0) return;
    switchNow();
  };

  /** What `promise` settled to, "failed" if it threw, or "too-slow" if `time` passed first */
  const withinTime = <T>(
    promise: Promise<T>,
    time: Temporal.Duration,
  ): Promise<T | "failed" | "too-slow"> =>
    Promise.race([
      promise.catch(() => "failed" as const),
      new Promise<"too-slow">((resolve) => page.after(time, () => resolve("too-slow"))),
    ]);

  /** Asks the server for a new version and waits for it to download: "ready" once one waits */
  const getNewVersion = async (
    onDownload: (percent: number | null) => void,
  ): Promise<"ready" | "latest" | "failed"> => {
    // Phones can leave either step hanging (no connection, a server that never answers)
    const asked = worker.askForNewVersion().then(() => true);
    if ((await withinTime(asked, ASKING_TIME)) !== true) return "failed";
    const download = worker.downloading();
    if (download) {
      onDownload(null);
      const stopWatching = download.watch(onDownload);
      const installed = await withinTime(download.installed(), DOWNLOADING_TIME);
      stopWatching();
      if (installed !== true) return "failed";
    }
    return worker.hasWaiting() ? "ready" : "latest";
  };

  return {
    hidden() {
      hiddenSince = page.now();
      lastReturn = null;
    },
    shown() {
      if (!hiddenSince) return;
      const now = page.now();
      lastReturn = { at: now, hiddenFor: hiddenSince.until(now), touched: false };
      hiddenSince = null;
      trySwitch();
    },
    touched() {
      if (lastReturn) lastReturn.touched = true;
    },
    /** A downloaded new version waits to take over */
    newVersionWaiting() {
      newVersionWaits = true;
      trySwitch();
    },
    /**
     * The new version took over this page's service worker: this page's own switch, or another
     * tab's. That tab doesn't reload this one in front of someone reading it: it waits for its own
     * moment.
     */
    tookOver() {
      if (switching) reload();
      else takenOverElsewhere = true;
    },
    /**
     * Asks for a new version now. Answers once the new version has downloaded (or failed to), so the
     * page never says it's switching to one that won't come, then switches.
     */
    async checkByHand(onDownload: (percent: number | null) => void): Promise<NewVersionCheck> {
      const found = await getNewVersion(onDownload);
      if (found !== "ready") return found;
      // Their own choice, so the page reloads in front of them. No need to wait for the plugin to
      // notice the new version too: on some phones it never does, and the page would stay stuck
      page.rememberSwitchByHand();
      switchNow();
      return "switching";
    },
    /**
     * The page being opened is one the device doesn't keep, and the server only has the new
     * version's. Nothing else is on screen, so it switches at once. If the reload comes back to the
     * same build, it answers "failed" instead of reloading forever; the next reload tries again.
     */
    async switchForMissingPage(): Promise<NewVersionCheck> {
      if (page.takeMissingPage()) return "failed";
      const found = worker.hasWaiting() ? "ready" : await getNewVersion(() => {});
      if (found !== "ready") return found;
      if (!page.rememberMissingPage()) return "failed";
      switchNow();
      return "switching";
    },
  };
}
