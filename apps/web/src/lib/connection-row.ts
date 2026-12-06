// What the connection row in the dock says, and when (components/ConnectionStatus.tsx). A plain
// state machine, judged at an explicit `now`, so its timing is tested without a browser.
//
// It keeps quiet about a connection that drops for a moment, says plainly when changes are only
// waiting, settles down on a long flight instead of shouting for hours, and once the connection is
// back shows the waiting changes going out before it folds away.

/** Offline this long before the row shows, so a flaky connection doesn't make the dock jump */
export const SHOW_AFTER_MS = 2_000;
/** Once shown, kept at least this long, so it never flickers past unread */
export const MIN_SHOWN_MS = 1_500;
/** The first stretch offline is tinted; after it the row settles to a quieter fill */
export const FRESH_MS = 10_000;
/** "All synced" stays this long, then the row folds away */
export const SYNCED_MS = 2_000;
/** Back online but changes still not sent after this long: the row says they're still waiting */
export const STUCK_AFTER_MS = 15_000;

export type RowPhase =
  /** Nothing to say */
  | "hidden"
  /** Offline, but not long enough to say so yet */
  | "pending"
  | "offline"
  /** Back online, sending what waited */
  | "sending"
  | "synced"
  /** Online, but changes still haven't gone */
  | "stuck";

export type ConnectionRow = {
  phase: RowPhase;
  /** When the phase began (epoch ms) */
  since: number;
  /** When the row last appeared, or null while it's hidden */
  shownAt: number | null;
  online: boolean;
  /** Changes waiting on this device right now */
  waiting: number;
  /** The most that were waiting when the connection came back, for "3 changes sent" */
  sending: number;
};

export function startRow(online: boolean, waiting: number, now: number): ConnectionRow {
  return advance({ phase: "hidden", since: now, shownAt: null, online, waiting, sending: 0 }, now);
}

/** The connection or the number of waiting changes changed */
export function updateRow(
  row: ConnectionRow,
  { online, waiting }: { online: boolean; waiting: number },
  now: number,
): ConnectionRow {
  const same = row.online === online && row.waiting === waiting;
  return advance(same ? row : { ...row, online, waiting }, now);
}

/** Time passed (a deadline from nextDeadline came due) */
export function tickRow(row: ConnectionRow, now: number): ConnectionRow {
  return advance(row, now);
}

/** "Try now" while stuck: say it's sending again, and wait the full time before calling it stuck */
export function retryRow(row: ConnectionRow, now: number): ConnectionRow {
  return row.phase === "stuck" ? advance(enter(row, "sending", now), now) : row;
}

export function isShown(row: ConnectionRow): boolean {
  return phaseShows(row.phase);
}

function phaseShows(phase: RowPhase): boolean {
  return phase !== "hidden" && phase !== "pending";
}

/** The dock shows the row unless the add field is in use, to leave room above the keyboard */
export function dockRowShown(rowShown: boolean, addFieldInUse: boolean): boolean {
  return rowShown && !addFieldInUse;
}

/** The first stretch offline, shown in the stronger tint */
export function isFresh(row: ConnectionRow, now: number): boolean {
  return row.phase === "offline" && now - row.since < FRESH_MS;
}

/** When the row next changes by itself, or null if only a new event can change it */
export function nextDeadline(row: ConnectionRow, now: number): number | null {
  switch (row.phase) {
    case "pending":
      return row.since + SHOW_AFTER_MS;
    case "offline":
      if (row.online) return (row.shownAt ?? now) + MIN_SHOWN_MS;
      return isFresh(row, now) ? row.since + FRESH_MS : null;
    case "sending":
      return row.since + STUCK_AFTER_MS;
    case "synced":
      return row.since + SYNCED_MS;
    case "hidden":
    case "stuck":
      return null;
  }
}

function enter(row: ConnectionRow, phase: RowPhase, now: number): ConnectionRow {
  const shown = phaseShows(phase);
  return { ...row, phase, since: now, shownAt: shown ? (row.shownAt ?? now) : null };
}

function advance(row: ConnectionRow, now: number): ConnectionRow {
  // Each step moves at most one phase; a few in a row settle where the inputs lead
  for (let step = 0; step < 6; step++) {
    const next = step1(row, now);
    if (next === row) return row;
    row = next;
  }
  return row;
}

/** One step from each phase, given what's true now */
const STEPS: Record<RowPhase, (row: ConnectionRow, now: number) => ConnectionRow> = {
  hidden: (row, now) => (row.online ? row : enter(row, "pending", now)),
  pending: (row, now) => {
    if (row.online) return enter(row, "hidden", now);
    return now - row.since >= SHOW_AFTER_MS ? enter(row, "offline", now) : row;
  },
  offline: (row, now) => {
    if (!row.online) return row;
    if (row.waiting > 0) return { ...enter(row, "sending", now), sending: row.waiting };
    // Nothing waited: fold away quietly, once it's been seen
    return now - (row.shownAt ?? now) >= MIN_SHOWN_MS ? enter(row, "hidden", now) : row;
  },
  sending: (row, now) => {
    if (row.online && row.waiting > 0 && now - row.since >= STUCK_AFTER_MS) {
      return enter(row, "stuck", now);
    }
    return whileSending(row, now);
  },
  stuck: whileSending,
  synced: (row, now) => {
    if (!row.online) return enter(row, "offline", now);
    return now - row.since >= SYNCED_MS ? enter(row, "hidden", now) : row;
  },
};

/** Sending or stuck: offline again, all sent, or one more waiting to count */
function whileSending(row: ConnectionRow, now: number): ConnectionRow {
  if (!row.online) return enter(row, "offline", now);
  if (row.waiting === 0) return enter(row, "synced", now);
  return row.waiting > row.sending ? { ...row, sending: row.waiting } : row;
}

function step1(row: ConnectionRow, now: number): ConnectionRow {
  return STEPS[row.phase](row, now);
}

/** "1 change", "3 changes" */
export function changesLabel(count: number): string {
  return count === 1 ? "1 change" : `${count} changes`;
}

/**
 * What the row says: a bold title, the detail after it, and the whole of it as one sentence for
 * its accessible name. `null` while it's hidden.
 */
export function rowText(
  row: ConnectionRow,
): { title: string; detail: string; label: string } | null {
  const waiting = changesLabel(row.waiting);
  switch (row.phase) {
    case "offline":
      return row.waiting === 0
        ? {
            title: "Offline",
            detail: "changes will wait on this phone",
            label: "Offline. Changes will wait on this phone",
          }
        : {
            title: "Offline",
            detail: `${waiting} waiting`,
            label: `Offline, ${waiting} waiting to sync`,
          };
    case "sending":
      return {
        title: "Back online",
        detail: `sending ${changesLabel(Math.max(row.waiting, 1))}…`,
        label: `Back online, sending ${changesLabel(Math.max(row.waiting, 1))}`,
      };
    case "synced":
      return {
        title: "All synced",
        detail: `${changesLabel(row.sending)} sent`,
        label: `All synced, ${changesLabel(row.sending)} sent`,
      };
    case "stuck":
      return {
        title: "Online",
        detail: `${waiting} waiting`,
        label: `Online, ${waiting} still waiting to sync`,
      };
    case "hidden":
    case "pending":
      return null;
  }
}

/**
 * What a screen reader hears when the phase changes (never on each tick or count change), or
 * null when there's nothing new to say
 */
export function announcement(before: ConnectionRow, after: ConnectionRow): string | null {
  if (before.phase === after.phase || !isShown(after)) return null;
  switch (after.phase) {
    case "offline":
      return after.waiting === 0
        ? "Offline. Changes will wait on this phone"
        : `Offline. ${changesLabel(after.waiting)} waiting`;
    case "sending":
      return `Back online, sending ${changesLabel(Math.max(after.waiting, 1))}`;
    case "synced":
      return "All synced";
    case "stuck":
      return `${changesLabel(after.waiting)} still waiting to sync`;
    case "hidden":
    case "pending":
      return null;
  }
}

/** What the shell shows: the row, when it was judged, its words, and what was last said aloud */
export type RowSnapshot = {
  row: ConnectionRow;
  now: number;
  /** What it says; kept while it folds away, so the words don't vanish mid-fold */
  text: ReturnType<typeof rowText>;
  /** What a screen reader was last told */
  said: string;
};

function snapshot(previous: RowSnapshot | null, row: ConnectionRow, now: number): RowSnapshot {
  return {
    row,
    now,
    text: rowText(row) ?? previous?.text ?? null,
    said: spoken(previous, row),
  };
}

/**
 * What the live region holds after this change. Saying the same sentence again (offline, back,
 * offline again) wouldn't change the region, so nothing would be read: a no-break space added or
 * taken away makes it a change.
 */
function spoken(previous: RowSnapshot | null, row: ConnectionRow): string {
  const said = previous?.said ?? "";
  const next = previous && announcement(previous.row, row);
  if (!next) return said;
  return said.trimEnd() === next && !said.endsWith("\u00a0") ? `${next}\u00a0` : next;
}

export type RowClock = {
  now: () => number;
  /** Runs `run` after `ms`; returns what cancels it */
  after: (run: () => void, ms: number) => () => void;
};

export type RowStore = {
  /** The connection or the number of waiting changes changed */
  update: (online: boolean, waiting: number) => void;
  /** "Try now" */
  retry: () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => RowSnapshot;
  /** Stops its timer */
  stop: () => void;
};

/**
 * Keeps the row and wakes itself at each deadline (showing after the delay, settling, folding
 * away), so a component only reads it. The clock is passed in, so tests run it on their own time.
 */
export function createRowStore(online: boolean, waiting: number, clock: RowClock): RowStore {
  let current = snapshot(null, startRow(online, waiting, clock.now()), clock.now());
  let cancel: (() => void) | null = null;
  const listeners = new Set<() => void>();

  /** `woke`: the timer fired, so time itself moved on (the tint settling) even if the row didn't */
  function set(next: (row: ConnectionRow, now: number) => ConnectionRow, woke = false) {
    const now = clock.now();
    const before = current;
    const row = next(before.row, now);
    if (row !== before.row || woke) current = snapshot(before, row, now);
    schedule();
    if (current !== before) for (const listener of listeners) listener();
  }

  function schedule() {
    cancel?.();
    cancel = null;
    const deadline = nextDeadline(current.row, current.now);
    if (deadline === null) return;
    cancel = clock.after(
      () => {
        cancel = null;
        set(tickRow, true);
      },
      Math.max(0, deadline - clock.now()),
    );
  }

  schedule();
  return {
    update: (isOnline, count) =>
      set((row, now) => updateRow(row, { online: isOnline, waiting: count }, now)),
    retry: () => set(retryRow),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => current,
    stop: () => {
      cancel?.();
      cancel = null;
    },
  };
}
