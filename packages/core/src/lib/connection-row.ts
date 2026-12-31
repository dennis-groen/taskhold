export const SHOW_AFTER_MS = 2_000;
export const MIN_SHOWN_MS = 1_500;
export const FRESH_MS = 10_000;
export const SYNCED_MS = 2_000;
export const STUCK_AFTER_MS = 15_000;

export type RowPhase = "hidden" | "pending" | "offline" | "sending" | "synced" | "stuck";

export type ConnectionRow = {
  phase: RowPhase;
  since: number;
  shownAt: number | null;
  online: boolean;
  waiting: number;
  waitingSince: number | null;
  failed: number;
  gaveUp: boolean;
  sending: number;
  retrying: boolean;
};

export type Connection = { online: boolean; waiting: number; failed: number };

export function startRow(online: boolean, waiting: number, now: number): ConnectionRow {
  return advance(
    {
      phase: "hidden",
      since: now,
      shownAt: null,
      online,
      waiting,
      waitingSince: waiting > 0 ? now : null,
      failed: 0,
      gaveUp: false,
      sending: 0,
      retrying: false,
    },
    now,
  );
}

export function updateRow(
  row: ConnectionRow,
  { online, waiting, failed }: Connection,
  now: number,
): ConnectionRow {
  const same = row.online === online && row.waiting === waiting && row.failed === failed;
  const since = waiting < row.waiting ? now : (row.waitingSince ?? now);
  const waitingSince = waiting > 0 ? since : null;
  const gaveUp = row.gaveUp || failed > row.failed;
  return advance(same ? row : { ...row, online, waiting, waitingSince, failed, gaveUp }, now);
}

export function tickRow(row: ConnectionRow, now: number): ConnectionRow {
  return advance(row, now);
}

export function retryRow(row: ConnectionRow, now: number): ConnectionRow {
  return row.phase === "stuck"
    ? advance({ ...enter(row, "sending", now), retrying: true }, now)
    : row;
}

export function isShown({ phase }: Pick<ConnectionRow, "phase">): boolean {
  return phase !== "hidden" && phase !== "pending";
}

export function dockRowShown(rowShown: boolean, addFieldInUse: boolean): boolean {
  return rowShown && !addFieldInUse;
}

export function isFresh(row: ConnectionRow, now: number): boolean {
  return row.phase === "offline" && now - row.since < FRESH_MS;
}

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
      return row.waitingSince === null ? null : row.waitingSince + STUCK_AFTER_MS;
    case "stuck":
      return null;
  }
}

function enter(row: ConnectionRow, phase: RowPhase, now: number): ConnectionRow {
  const shown = isShown({ phase });
  return {
    ...row,
    phase,
    since: now,
    shownAt: shown ? (row.shownAt ?? now) : null,
    retrying: false,
  };
}

function startSending(row: ConnectionRow, phase: RowPhase, now: number): ConnectionRow {
  return { ...enter(row, phase, now), sending: row.waiting, gaveUp: false };
}

function advance(row: ConnectionRow, now: number): ConnectionRow {
  for (let step = 0; step < 6; step++) {
    const next = STEPS[row.phase](row, now);
    if (next === row) return row;
    row = next;
  }
  return row;
}

const STEPS: Record<RowPhase, (row: ConnectionRow, now: number) => ConnectionRow> = {
  hidden: (row, now) => {
    if (!row.online) return enter(row, "pending", now);
    const stuck = row.waitingSince !== null && now - row.waitingSince >= STUCK_AFTER_MS;
    return stuck ? startSending(row, "stuck", now) : row;
  },
  pending: (row, now) => {
    if (row.online) return enter(row, "hidden", now);
    return now - row.since >= SHOW_AFTER_MS ? enter(row, "offline", now) : row;
  },
  offline: (row, now) => {
    if (!row.online) return row;
    if (row.waiting > 0) return startSending(row, "sending", now);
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

function whileSending(row: ConnectionRow, now: number): ConnectionRow {
  if (!row.online) return enter(row, "offline", now);
  if (row.waiting === 0) return enter(row, row.gaveUp ? "hidden" : "synced", now);
  return row.waiting > row.sending ? { ...row, sending: row.waiting } : row;
}

export function changesLabel(count: number): string {
  return count === 1 ? "1 change" : `${count} changes`;
}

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
    case "sending": {
      const title = row.retrying ? "Trying again" : "Back online";
      const sending = `sending ${changesLabel(Math.max(row.waiting, 1))}`;
      return { title, detail: `${sending}…`, label: `${title}, ${sending}` };
    }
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

export function announcement(before: ConnectionRow, after: ConnectionRow): string | null {
  if (before.phase === after.phase || !isShown(after)) return null;
  switch (after.phase) {
    case "offline":
      return after.waiting === 0
        ? "Offline. Changes will wait on this phone"
        : `Offline. ${changesLabel(after.waiting)} waiting`;
    case "sending":
      return rowText(after)?.label ?? null;
    case "synced":
      return "All synced";
    case "stuck":
      return `${changesLabel(after.waiting)} still waiting to sync`;
    case "hidden":
    case "pending":
      return null;
  }
}

export type RowSnapshot = {
  row: ConnectionRow;
  now: number;
  text: ReturnType<typeof rowText>;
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

function spoken(previous: RowSnapshot | null, row: ConnectionRow): string {
  const said = previous?.said ?? "";
  const next = previous && announcement(previous.row, row);
  if (!next) return said;
  return said.trimEnd() === next && !said.endsWith("\u00a0") ? `${next}\u00a0` : next;
}

export type RowClock = {
  now: () => number;
  after: (run: () => void, ms: number) => () => void;
};

export type RowStore = {
  update: (connection: Connection) => void;
  retry: () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => RowSnapshot;
  stop: () => void;
};

export function createRowStore(online: boolean, waiting: number, clock: RowClock): RowStore {
  let current = snapshot(null, startRow(online, waiting, clock.now()), clock.now());
  let cancel: (() => void) | null = null;
  const listeners = new Set<() => void>();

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
    update: (connection) => set((row, now) => updateRow(row, connection, now)),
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
