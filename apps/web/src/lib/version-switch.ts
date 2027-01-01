import type { NewVersionCheck } from "./new-version.ts";

export type NewVersionWorker = {
  askForNewVersion(): Promise<void>;
  downloading(): {
    installed(): Promise<boolean>;
    watch(onPercent: (percent: number) => void): () => void;
  } | null;
  hasWaiting(): boolean;
  takeOver(tookOver: () => void): void;
};

export type VersionSwitchPage = {
  now(): Temporal.Instant;
  after(time: Temporal.Duration, run: () => void): void;
  somethingInUse(): boolean;
  reload(): void;
  rememberSwitchByHand(): void;
  rememberMissingPage(): boolean;
  takeMissingPage(): boolean;
};

export type VersionSwitch = ReturnType<typeof createVersionSwitch>;

const AWAY_LONG_ENOUGH = Temporal.Duration.from({ minutes: 30 });
const STILL_ARRIVING = Temporal.Duration.from({ seconds: 10 });
const ASKING_TIME = Temporal.Duration.from({ seconds: 20 });
const DOWNLOADING_TIME = Temporal.Duration.from({ minutes: 2 });
const TAKING_OVER_TIME = Temporal.Duration.from({ seconds: 4 });

export function createVersionSwitch(worker: NewVersionWorker, page: VersionSwitchPage) {
  let hiddenSince: Temporal.Instant | null = null;
  let lastReturn: {
    at: Temporal.Instant;
    hiddenFor: Temporal.Duration;
    touched: boolean;
  } | null = null;
  let newVersionWaits = false;
  let switching = false;
  let takenOverElsewhere = false;
  let reloaded = false;

  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    page.reload();
  };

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

  const trySwitch = () => {
    const back = lastReturn;
    if (!newVersionWaits || !back) return;
    if (back.touched || page.somethingInUse()) return;
    const sinceReturn = back.at.until(page.now());
    if (Temporal.Duration.compare(sinceReturn, STILL_ARRIVING) > 0) return;
    if (Temporal.Duration.compare(back.hiddenFor, AWAY_LONG_ENOUGH) < 0) return;
    switchNow();
  };

  const withinTime = <T>(
    promise: Promise<T>,
    time: Temporal.Duration,
  ): Promise<T | "failed" | "too-slow"> =>
    Promise.race([
      promise.catch(() => "failed" as const),
      new Promise<"too-slow">((resolve) => page.after(time, () => resolve("too-slow"))),
    ]);

  const getNewVersion = async (
    onDownload: (percent: number | null) => void,
  ): Promise<"ready" | "latest" | "failed"> => {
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
    return worker.hasWaiting() || takenOverElsewhere ? "ready" : "latest";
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
    newVersionWaiting() {
      newVersionWaits = true;
      trySwitch();
    },
    tookOver() {
      if (switching) reload();
      else takenOverElsewhere = true;
    },
    async checkByHand(onDownload: (percent: number | null) => void): Promise<NewVersionCheck> {
      const found = await getNewVersion(onDownload);
      if (found !== "ready") return found;
      if (page.somethingInUse()) return "waiting";
      page.rememberSwitchByHand();
      switchNow();
      return "switching";
    },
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
