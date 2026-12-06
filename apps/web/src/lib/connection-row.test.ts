import { describe, expect, it } from "vitest";

import {
  announcement,
  createRowStore,
  dockRowShown,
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

const offline = (waiting = 0) => ({ online: false, waiting });
const online = (waiting = 0) => ({ online: true, waiting });

/** Offline from t=0 and shown at SHOW_AFTER_MS, with `waiting` changes */
function shownOffline(waiting: number): ConnectionRow {
  return tickRow(startRow(false, waiting, 0), SHOW_AFTER_MS);
}

describe("the connection row", () => {
  it("says nothing while online", () => {
    const row = startRow(true, 0, 0);
    expect(isShown(row)).toBe(false);
    expect(nextDeadline(row, 0)).toBeNull();
  });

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

  it("is tinted for its first ten seconds, then settles", () => {
    const row = shownOffline(1);
    expect(isFresh(row, SHOW_AFTER_MS)).toBe(true);
    expect(nextDeadline(row, SHOW_AFTER_MS)).toBe(SHOW_AFTER_MS + FRESH_MS);
    expect(isFresh(row, SHOW_AFTER_MS + FRESH_MS)).toBe(false);
    // Settled, nothing more happens by itself for the rest of the flight
    expect(nextDeadline(row, SHOW_AFTER_MS + FRESH_MS)).toBeNull();
  });

  it("counts waiting changes in place while offline", () => {
    const row = updateRow(shownOffline(1), offline(3), 60_000);
    expect(row.phase).toBe("offline");
    expect(rowText(row)?.detail).toBe("3 changes waiting");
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

  it("folds away quietly when nothing waited, once it has been seen", () => {
    const shown = shownOffline(0);
    // Back just after it appeared: held long enough to read
    let row = updateRow(shown, online(0), SHOW_AFTER_MS + 200);
    expect(row.phase).toBe("offline");
    expect(nextDeadline(row, SHOW_AFTER_MS + 200)).toBe(SHOW_AFTER_MS + MIN_SHOWN_MS);
    row = tickRow(row, SHOW_AFTER_MS + MIN_SHOWN_MS);
    expect(row.phase).toBe("hidden");

    expect(updateRow(shown, online(0), 60_000).phase).toBe("hidden");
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

  it("goes back to sending when Try now is tapped while stuck", () => {
    const stuck = tickRow(updateRow(shownOffline(1), online(1), 0), STUCK_AFTER_MS);
    const row = retryRow(stuck, STUCK_AFTER_MS + 1);
    expect(row.phase).toBe("sending");
    expect(nextDeadline(row, STUCK_AFTER_MS + 1)).toBe(2 * STUCK_AFTER_MS + 1);
    // Anywhere else, Try now changes nothing on the row
    const off = shownOffline(1);
    expect(retryRow(off, 5_000)).toBe(off);
  });

  it("shows offline straight away, tinted again, when the connection drops while sending", () => {
    let row = updateRow(shownOffline(2), online(2), 60_000);
    row = updateRow(row, offline(2), 61_000);
    expect(row.phase).toBe("offline");
    expect(isFresh(row, 61_000)).toBe(true);
  });

  it("says each kind of offline plainly", () => {
    expect(rowText(shownOffline(0))).toEqual({
      title: "Offline",
      detail: "changes will wait on this phone",
      label: "Offline. Changes will wait on this phone",
    });
    expect(rowText(shownOffline(1))?.label).toBe("Offline, 1 change waiting to sync");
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

  it("says once that changes are still waiting", () => {
    const sending = updateRow(shownOffline(1), online(1), 0);
    const stuck = tickRow(sending, STUCK_AFTER_MS);
    expect(announcement(sending, stuck)).toBe("1 change still waiting to sync");
  });

  it("stays quiet about a short drop that never showed", () => {
    expect(announcement(startRow(true, 0, 0), startRow(false, 0, 0))).toBeNull();
  });
});

/** A clock the test moves by hand, firing timers as it passes them */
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

    store.update(false, 1);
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

  it("doesn't wake its readers when nothing it shows has changed", () => {
    const { clock } = fakeClock();
    const store = createRowStore(true, 0, clock);
    let renders = 0;
    store.subscribe(() => renders++);
    store.update(true, 0);
    store.update(true, 0);
    expect(renders).toBe(0);
  });

  it("keeps its words while folding away, so they don't vanish mid-fold", () => {
    const { clock, advance } = fakeClock();
    const store = createRowStore(false, 2, clock);
    advance(SHOW_AFTER_MS);
    store.update(true, 2);
    store.update(true, 0);
    advance(SYNCED_MS);
    const { row, text } = store.getSnapshot();
    expect(row.phase).toBe("hidden");
    expect(text?.title).toBe("All synced");
  });

  it("stops its timer when stopped", () => {
    const { clock, pending } = fakeClock();
    const store = createRowStore(false, 0, clock);
    expect(pending()).toBe(1);
    store.stop();
    expect(pending()).toBe(0);
  });
});

describe("the dock's connection row", () => {
  it("folds away while the add field is in use, and only then", () => {
    expect(dockRowShown(true, false)).toBe(true);
    expect(dockRowShown(true, true)).toBe(false);
    expect(dockRowShown(false, false)).toBe(false);
  });
});

describe("saying the same thing twice", () => {
  it("still changes what screen readers hear when a state comes round again", () => {
    const { clock, advance } = fakeClock();
    const store = createRowStore(false, 0, clock);
    /** Back online with nothing waiting, so it folds away without a word, then offline again */
    function backAndOfflineAgain() {
      store.update(true, 0);
      advance(MIN_SHOWN_MS);
      expect(store.getSnapshot().row.phase).toBe("hidden");
      store.update(false, 0);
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
