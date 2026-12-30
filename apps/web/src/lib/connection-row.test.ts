import { describe, expect, it } from "vitest";

import {
  announcement,
  createRowStore,
  FRESH_MS,
  isFresh,
  isShown,
  MIN_SHOWN_MS,
  nextDeadline,
  retryRow,
  rowText,
  SHOW_AFTER_MS,
  startRow,
  STUCK_AFTER_MS,
  SYNCED_MS,
  tickRow,
  updateRow,
  type ConnectionRow,
  type RowClock,
} from "./connection-row.ts";

const offline = (waiting = 0) => ({ online: false, waiting, failed: 0 });
const online = (waiting = 0) => ({ online: true, waiting, failed: 0 });

function shownOffline(waiting: number): ConnectionRow {
  return tickRow(startRow(false, waiting, 0), SHOW_AFTER_MS);
}

describe("the connection row", () => {
  it("shows only after two seconds offline, so a dropped moment doesn't make the dock jump", () => {
    let row = startRow(false, 0, 0);
    expect(isShown(row)).toBe(false);
    expect(nextDeadline(row, 0)).toBe(SHOW_AFTER_MS);
    row = tickRow(row, SHOW_AFTER_MS - 1);
    expect(isShown(row)).toBe(false);
    row = tickRow(row, SHOW_AFTER_MS);
    expect(row.phase).toBe("offline");
  });

  it("never shows when the connection comes back within the two seconds", () => {
    const row = updateRow(startRow(false, 1, 0), online(1), 1_000);
    expect(row.phase).toBe("hidden");
  });

  it("sends what waited once back online, then says all synced and folds away", () => {
    let row = updateRow(shownOffline(3), offline(3), 5_000);
    row = updateRow(row, online(3), 60_000);
    expect(row.phase).toBe("sending");
    expect(rowText(row)?.detail).toBe("sending 3 changes…");

    row = updateRow(row, online(1), 60_500);
    expect(row.phase).toBe("sending");
    row = updateRow(row, online(0), 61_000);
    expect(row.phase).toBe("synced");
    expect(rowText(row)?.detail).toBe("3 changes sent");

    row = tickRow(row, 61_000 + SYNCED_MS);
    expect(row.phase).toBe("hidden");
  });

  it("says changes are still waiting when they haven't gone a while after coming back", () => {
    let row = updateRow(shownOffline(1), online(1), 60_000);
    expect(nextDeadline(row, 60_000)).toBe(60_000 + STUCK_AFTER_MS);
    row = tickRow(row, 60_000 + STUCK_AFTER_MS);
    expect(row.phase).toBe("stuck");
    expect(rowText(row)).toEqual({
      title: "Online",
      detail: "1 change waiting",
      label: "Online, 1 change still waiting to sync",
    });
  });

  it("says changes are waiting when they don't go, though the browser says it's online", () => {
    let row = updateRow(startRow(true, 0, 0), online(1), 5_000);
    expect(isShown(row)).toBe(false);
    expect(nextDeadline(row, 5_000)).toBe(5_000 + STUCK_AFTER_MS);

    row = updateRow(row, online(2), 12_000);
    row = tickRow(row, 5_000 + STUCK_AFTER_MS - 1);
    expect(isShown(row)).toBe(false);
    row = tickRow(row, 5_000 + STUCK_AFTER_MS);
    expect(row.phase).toBe("stuck");
    expect(rowText(row)?.detail).toBe("2 changes waiting");

    row = updateRow(row, online(0), 30_000);
    expect(rowText(row)?.detail).toBe("2 changes sent");
  });

  it("stays away while changes made online go through one after the other", () => {
    let row = startRow(true, 0, 0);
    for (let at = 0; at < 60_000; at += 10_000) {
      row = updateRow(row, online(1), at);
      row = updateRow(row, online(0), at + 9_000);
      expect(isShown(row)).toBe(false);
    }
    expect(nextDeadline(row, 60_000)).toBeNull();
  });

  it("folds away without saying all synced when a change was given up on", () => {
    let row = tickRow(startRow(true, 2, 0), STUCK_AFTER_MS);
    expect(row.phase).toBe("stuck");

    row = updateRow(row, { online: true, waiting: 1, failed: 1 }, 60_000);
    expect(row.phase).toBe("stuck");
    row = retryRow(row, 61_000);
    row = updateRow(row, { online: true, waiting: 0, failed: 1 }, 62_000);
    expect(row.phase).toBe("hidden");
  });

  it("says all synced again for the changes after one that was given up on", () => {
    let row = updateRow(startRow(true, 1, 0), { online: true, waiting: 0, failed: 1 }, 1_000);
    row = updateRow(row, { online: false, waiting: 1, failed: 1 }, 5_000);
    row = tickRow(row, 5_000 + SHOW_AFTER_MS);
    row = updateRow(row, { online: true, waiting: 1, failed: 1 }, 60_000);
    row = updateRow(row, { online: true, waiting: 0, failed: 1 }, 61_000);
    expect(row.phase).toBe("synced");
  });

  it("stays away while changes keep going through, though another is always behind them", () => {
    let row = startRow(true, 1, 0);
    for (let at = 1_000; at < 60_000; at += 1_000) {
      row = updateRow(row, online(2), at);
      row = updateRow(row, online(1), at + 500);
      expect(isShown(row)).toBe(false);
    }
  });

  it("doesn't say it's back online after Try now, as it may never have been offline", () => {
    const stuck = tickRow(startRow(true, 1, 0), STUCK_AFTER_MS);
    const row = retryRow(stuck, 20_000);
    expect(rowText(row)).toEqual({
      title: "Trying again",
      detail: "sending 1 change…",
      label: "Trying again, sending 1 change",
    });
    expect(announcement(stuck, row)).toBe("Trying again, sending 1 change");
    expect(rowText(updateRow(shownOffline(1), online(1), 9_000))?.title).toBe("Back online");
  });

  it("goes back to sending when Try now is tapped while stuck", () => {
    const stuck = tickRow(updateRow(shownOffline(1), online(1), 0), STUCK_AFTER_MS);
    const row = retryRow(stuck, STUCK_AFTER_MS + 1);
    expect(row.phase).toBe("sending");
    expect(nextDeadline(row, STUCK_AFTER_MS + 1)).toBe(2 * STUCK_AFTER_MS + 1);
    const off = shownOffline(1);
    expect(retryRow(off, 5_000)).toBe(off);
  });
});

describe("what a screen reader hears", () => {
  it("speaks once per state, never as the count changes", () => {
    const hidden = startRow(false, 0, 0);
    const off = shownOffline(1);
    expect(announcement(hidden, off)).toBe("Offline. 1 change waiting");
    expect(announcement(off, updateRow(off, offline(2), 9_000))).toBeNull();

    const sending = updateRow(off, online(2), 9_000);
    expect(announcement(off, sending)).toBe("Back online, sending 2 changes");
    const synced = updateRow(sending, online(0), 9_500);
    expect(announcement(sending, synced)).toBe("All synced");
    expect(announcement(synced, tickRow(synced, 9_500 + SYNCED_MS))).toBeNull();
  });
});

function fakeClock() {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: RowClock = {
    now: () => now,
    after: (run, ms) => {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
  };
  function advance(ms: number) {
    const until = now + ms;
    for (;;) {
      const due = timers.filter((timer) => timer.at <= until).toSorted((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((timer) => timer !== due);
      now = due.at;
      due.run();
    }
    now = until;
  }
  return { clock, advance, pending: () => timers.length };
}

describe("the connection row's store", () => {
  it("shows itself after the delay, settles, and tells its readers each time", () => {
    const { clock, advance } = fakeClock();
    const store = createRowStore(true, 0, clock);
    let renders = 0;
    store.subscribe(() => renders++);

    store.update(offline(1));
    expect(isShown(store.getSnapshot().row)).toBe(false);
    advance(SHOW_AFTER_MS);
    expect(store.getSnapshot().row.phase).toBe("offline");
    expect(store.getSnapshot().said).toBe("Offline. 1 change waiting");

    const { row, now } = store.getSnapshot();
    expect(isFresh(row, now)).toBe(true);
    advance(FRESH_MS);
    const settled = store.getSnapshot();
    expect(isFresh(settled.row, settled.now)).toBe(false);
    expect(renders).toBe(3);
  });

  it("keeps its words while folding away, so they don't vanish mid-fold", () => {
    const { clock, advance } = fakeClock();
    const store = createRowStore(false, 2, clock);
    advance(SHOW_AFTER_MS);
    store.update(online(2));
    store.update(online(0));
    advance(SYNCED_MS);
    const { row, text } = store.getSnapshot();
    expect(row.phase).toBe("hidden");
    expect(text?.title).toBe("All synced");
  });
});

describe("saying the same thing twice", () => {
  it("still changes what screen readers hear when a state comes round again", () => {
    const { clock, advance } = fakeClock();
    const store = createRowStore(false, 0, clock);
    function backAndOfflineAgain() {
      store.update(online(0));
      advance(MIN_SHOWN_MS);
      expect(store.getSnapshot().row.phase).toBe("hidden");
      store.update(offline(0));
      advance(SHOW_AFTER_MS);
      return store.getSnapshot().said;
    }
    advance(SHOW_AFTER_MS);
    const first = store.getSnapshot().said;
    expect(first).toBe("Offline. Changes will wait on this phone");

    const again = backAndOfflineAgain();
    expect(again.trim()).toBe(first);
    expect(again).not.toBe(first);
    expect(backAndOfflineAgain()).not.toBe(again);
  });
});
