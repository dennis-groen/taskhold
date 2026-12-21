import { describe, expect, it } from "vitest";

import type { NewVersionCheck } from "./new-version.ts";
import { createVersionSwitch, type NewVersionWorker } from "./version-switch.ts";

const minutes = (count: number) => Temporal.Duration.from({ minutes: count });
const seconds = (count: number) => Temporal.Duration.from({ seconds: count });

/** A promise the test settles by hand, or never */
function later<T>() {
  let settle!: (value: T) => void;
  let fail!: (reason: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  return { promise, settle, fail };
}

/** Lets the switch's awaits run: every promise that can settle has, once this resolves */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A service worker as the switch sees it. By default it answers at once, finds nothing new, and a
 * waiting version says it took over as soon as it's told to, like most phones.
 */
function fakeWorker() {
  const state = {
    asking: Promise.resolve(),
    download: null as null | {
      installed: Promise<boolean>;
      report: ((percent: number) => void) | null;
      watching: boolean;
    },
    waiting: false,
    /** Whether the waiting version says it took over when told to: false for a phone that never does */
    saysItTookOver: true,
    /** What the switch asked to hear when the waiting version takes over, once it told it to */
    tookOver: null as null | (() => void),
  };
  const worker: NewVersionWorker = {
    askForNewVersion: () => state.asking,
    downloading() {
      const download = state.download;
      if (!download) return null;
      return {
        installed: () => download.installed,
        watch(onPercent) {
          download.report = onPercent;
          download.watching = true;
          return () => {
            download.watching = false;
          };
        },
      };
    },
    hasWaiting: () => state.waiting,
    takeOver(tookOver) {
      state.tookOver = tookOver;
      if (state.saysItTookOver) tookOver();
    },
  };
  return Object.assign(state, { worker });
}

/** The page around the switch: a clock the test moves, and what happened, in order */
function fakePage() {
  let now = Temporal.Instant.from("2026-12-12T09:00:00Z");
  let timers: { at: Temporal.Instant; run: () => void }[] = [];
  const page = {
    inUse: false,
    /** This build already switched for a missing page */
    missingPageNoted: false,
    canKeepNotes: true,
    happened: [] as ("reloaded" | "remembered" | "noted missing page")[],
    get reloads() {
      return page.happened.filter((each) => each === "reloaded").length;
    },
    /** Moves the clock on, running each timer that comes due */
    async advance(time: Temporal.Duration) {
      const until = now.add(time);
      for (;;) {
        await settled();
        const due = timers
          .filter((timer) => Temporal.Instant.compare(timer.at, until) <= 0)
          .toSorted((a, b) => Temporal.Instant.compare(a.at, b.at))[0];
        if (!due) break;
        timers = timers.filter((timer) => timer !== due);
        now = due.at;
        due.run();
      }
      now = until;
      await settled();
    },
    port: {
      now: () => now,
      after(time: Temporal.Duration, run: () => void) {
        timers.push({ at: now.add(time), run });
      },
      somethingInUse: () => page.inUse,
      reload: () => page.happened.push("reloaded"),
      rememberSwitchByHand: () => page.happened.push("remembered"),
      rememberMissingPage() {
        if (!page.canKeepNotes) return false;
        page.missingPageNoted = true;
        page.happened.push("noted missing page");
        return true;
      },
      takeMissingPage() {
        const noted = page.missingPageNoted;
        page.missingPageNoted = false;
        return noted;
      },
    },
  };
  return page;
}

function setUp() {
  const worker = fakeWorker();
  const page = fakePage();
  const versionSwitch = createVersionSwitch(worker.worker, page.port);
  /** The hourly check found a new version, downloaded it, and it now waits */
  const newVersionWaits = () => {
    worker.waiting = true;
    versionSwitch.newVersionWaiting();
  };
  /** The app goes to the background for `time` and comes back */
  const away = async (time: Temporal.Duration) => {
    versionSwitch.hidden();
    await page.advance(time);
    versionSwitch.shown();
  };
  return { worker, page, versionSwitch, newVersionWaits, away };
}

/** Checks by hand, keeping what it answers and the download percentages it reports */
function checkByHand(versionSwitch: ReturnType<typeof createVersionSwitch>) {
  const check = {
    answer: null as NewVersionCheck | null,
    downloaded: [] as (number | null)[],
  };
  void versionSwitch
    .checkByHand((percent) => check.downloaded.push(percent))
    .then((answer) => {
      check.answer = answer;
    });
  return check;
}

describe("switching to a new version when the app comes back", () => {
  it("switches after half an hour or more in the background", async () => {
    const { page, newVersionWaits, away } = setUp();
    newVersionWaits();
    expect(page.reloads).toBe(0);
    await away(minutes(30));
    expect(page.reloads).toBe(1);
  });

  it("switches after a day away too", async () => {
    const { page, newVersionWaits, away } = setUp();
    newVersionWaits();
    await away(minutes(60 * 24));
    expect(page.reloads).toBe(1);
  });

  it("waits when the person only looked away for a moment", async () => {
    const { page, newVersionWaits, away } = setUp();
    newVersionWaits();
    await away(minutes(29));
    expect(page.reloads).toBe(0);
  });

  it("does nothing on a return when no new version waits", async () => {
    const { page, away } = setUp();
    await away(minutes(60));
    expect(page.reloads).toBe(0);
  });

  it("waits while a sheet is open or a field is in use, until the next return", async () => {
    const { page, newVersionWaits, away } = setUp();
    newVersionWaits();
    page.inUse = true;
    await away(minutes(60));
    expect(page.reloads).toBe(0);
    page.inUse = false;
    await away(minutes(60));
    expect(page.reloads).toBe(1);
  });

  it("still switches when the new version turns up a few seconds after coming back", async () => {
    const { page, newVersionWaits, away } = setUp();
    await away(minutes(60));
    await page.advance(seconds(10));
    newVersionWaits();
    expect(page.reloads).toBe(1);
  });

  it("waits for the next return once the person has had time to start reading", async () => {
    const { page, newVersionWaits, away } = setUp();
    await away(minutes(60));
    await page.advance(seconds(11));
    newVersionWaits();
    expect(page.reloads).toBe(0);
  });

  it("waits once anything has been touched since coming back", async () => {
    const { page, versionSwitch, newVersionWaits, away } = setUp();
    await away(minutes(60));
    versionSwitch.touched();
    await page.advance(seconds(2));
    newVersionWaits();
    expect(page.reloads).toBe(0);
  });

  it("forgets a touch from before going away", async () => {
    const { page, versionSwitch, newVersionWaits, away } = setUp();
    newVersionWaits();
    versionSwitch.touched();
    await away(minutes(60));
    expect(page.reloads).toBe(1);
  });

  it("doesn't count a return when the app was never seen going away", async () => {
    const { page, versionSwitch, newVersionWaits } = setUp();
    newVersionWaits();
    versionSwitch.shown();
    expect(page.reloads).toBe(0);
  });
});

describe("a switch reloads exactly once", () => {
  it("reloads after a few seconds on a phone that never says the new version took over", async () => {
    const { worker, page, newVersionWaits, away } = setUp();
    worker.saysItTookOver = false;
    newVersionWaits();
    await away(minutes(60));
    expect(page.reloads).toBe(0);
    await page.advance(seconds(3));
    expect(page.reloads).toBe(0);
    await page.advance(seconds(1));
    expect(page.reloads).toBe(1);
  });

  it("reloads once when the take-over, activation and the fallback all arrive", async () => {
    const { worker, page, versionSwitch, newVersionWaits, away } = setUp();
    worker.saysItTookOver = false;
    newVersionWaits();
    await away(minutes(60));
    worker.tookOver?.(); // controllerchange
    worker.tookOver?.(); // the waiting version became activated
    versionSwitch.tookOver(); // the plugin's onNeedReload
    await page.advance(seconds(4));
    expect(page.reloads).toBe(1);
  });

  it("reloads once when two reasons ask to switch", async () => {
    const { page, versionSwitch, newVersionWaits, away } = setUp();
    newVersionWaits();
    await away(minutes(60));
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(4));
    expect(check.answer).toBe("switching");
    expect(page.reloads).toBe(1);
  });

  it("doesn't reload in front of someone when another tab switched", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.waiting = true;
    versionSwitch.tookOver();
    await page.advance(seconds(10));
    expect(page.reloads).toBe(0);
  });

  it("reloads at once on its own switch after another tab took over", async () => {
    const { worker, page, versionSwitch, newVersionWaits, away } = setUp();
    newVersionWaits();
    versionSwitch.tookOver();
    await away(minutes(60));
    expect(page.reloads).toBe(1);
    expect(worker.tookOver).toBeNull();
    await page.advance(seconds(4));
    expect(page.reloads).toBe(1);
  });

  it("reloads at once when nothing waits to take over any more", async () => {
    const { worker, page, versionSwitch, away } = setUp();
    versionSwitch.newVersionWaiting();
    await away(minutes(60));
    expect(page.reloads).toBe(1);
    expect(worker.tookOver).toBeNull();
  });
});

describe("checking for a new version by hand", () => {
  it("answers latest when no new version waits", async () => {
    const { page, versionSwitch } = setUp();
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(0));
    expect(check.answer).toBe("latest");
    expect(check.downloaded).toEqual([]);
    expect(page.reloads).toBe(0);
  });

  it("switches at once to a new version already waiting, remembering the build first", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.waiting = true;
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(0));
    expect(check.answer).toBe("switching");
    expect(page.happened).toEqual(["remembered", "reloaded"]);
  });

  it("fails when asking the server gets no answer in 20 seconds", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.asking = later<void>().promise;
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(19));
    expect(check.answer).toBeNull();
    await page.advance(seconds(1));
    expect(check.answer).toBe("failed");
  });

  it("fails when asking the server fails", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.asking = Promise.reject(new Error("Offline"));
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(0));
    expect(check.answer).toBe("failed");
  });

  it("reports the download while it runs, then stops watching and switches", async () => {
    const { worker, page, versionSwitch } = setUp();
    const installed = later<boolean>();
    worker.download = { installed: installed.promise, report: null, watching: false };
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(1));
    expect(worker.download.watching).toBe(true);
    worker.download.report?.(40);
    worker.download.report?.(100);
    worker.waiting = true;
    installed.settle(true);
    await page.advance(seconds(1));
    expect(check.downloaded).toEqual([null, 40, 100]);
    expect(worker.download.watching).toBe(false);
    expect(check.answer).toBe("switching");
    expect(page.happened).toEqual(["remembered", "reloaded"]);
  });

  it("fails when the download stalls for 2 minutes, and stops watching it", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.download = { installed: later<boolean>().promise, report: null, watching: false };
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(119));
    expect(check.answer).toBeNull();
    await page.advance(seconds(1));
    expect(check.answer).toBe("failed");
    expect(worker.download.watching).toBe(false);
    expect(page.reloads).toBe(0);
  });

  it("fails when the downloaded version is thrown away", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.download = { installed: Promise.resolve(false), report: null, watching: false };
    const check = checkByHand(versionSwitch);
    await page.advance(seconds(0));
    expect(check.answer).toBe("failed");
  });
});

describe("opening a page the server no longer has", () => {
  it("switches at once to a version already waiting, even when the server can't be asked", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.waiting = true;
    worker.asking = Promise.reject(new Error("Offline"));
    worker.asking.catch(() => {});
    expect(await versionSwitch.switchForMissingPage()).toBe("switching");
    // Not as a switch by hand: nobody asked for one on the What's new page
    expect(page.happened).toEqual(["noted missing page", "reloaded"]);
  });

  it("downloads the new version first when none waits yet", async () => {
    const { worker, page, versionSwitch } = setUp();
    const installed = later<boolean>();
    worker.download = { installed: installed.promise, report: null, watching: false };
    const answer = versionSwitch.switchForMissingPage();
    await page.advance(seconds(1));
    expect(page.reloads).toBe(0);
    worker.waiting = true;
    installed.settle(true);
    expect(await answer).toBe("switching");
    expect(page.reloads).toBe(1);
  });

  it("answers latest without reloading when there's no new version", async () => {
    const { page, versionSwitch } = setUp();
    expect(await versionSwitch.switchForMissingPage()).toBe("latest");
    expect(page.happened).toEqual([]);
  });

  it("stops when the reload came back to the same build, and tries again on the next", async () => {
    const { worker, page } = setUp();
    worker.waiting = true;
    const afterReload = () => createVersionSwitch(worker.worker, page.port).switchForMissingPage();
    expect(await afterReload()).toBe("switching");
    expect(await afterReload()).toBe("failed");
    expect(page.reloads).toBe(1);
    expect(await afterReload()).toBe("switching");
    expect(page.reloads).toBe(2);
  });

  it("doesn't reload when the device can't keep that it did", async () => {
    const { worker, page, versionSwitch } = setUp();
    worker.waiting = true;
    page.canKeepNotes = false;
    expect(await versionSwitch.switchForMissingPage()).toBe("failed");
    expect(page.reloads).toBe(0);
  });
});
