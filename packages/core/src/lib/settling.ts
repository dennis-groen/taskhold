export const SETTLE_AFTER_MS = 2_500;

export const HOLD_AT_LEAST_MS = 1_200;

export const LEAVE = { duration: 300, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };

const FOLD_AT_MOST_MS = LEAVE.duration + 200;

export type SettleClock = {
  now: () => number;
  after: (run: () => void, ms: number) => () => void;
};

export type Fold = () => { done: Promise<void>; cancel: () => void };

export type SettlingSnapshot<T> = {
  ids: ReadonlySet<string>;
  looks: ReadonlyMap<string, T>;
  quiet: boolean;
};

export type Settling<T extends { id: string }> = {
  touch: (id: string, look?: T) => void;
  holdForOthers: (ids: readonly string[]) => void;
  stir: () => void;
  letGo: (id: string) => void;
  shown: (items: readonly T[]) => T[];
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SettlingSnapshot<T>;
  stop: () => void;
};

export function waitForOthers(leftOfRunning: number | null): number | null {
  if (leftOfRunning === null) return SETTLE_AFTER_MS;
  return leftOfRunning >= HOLD_AT_LEAST_MS ? null : HOLD_AT_LEAST_MS;
}

export function splitAtViewTop<Part>(
  parts: readonly { part: Part; top: number; height: number }[],
  visibleTop: number,
): { fold: Part[]; scrollBack: number } {
  const above = parts.filter(({ top }) => top < visibleTop);
  return {
    fold: parts.filter(({ top }) => top >= visibleTop).map(({ part }) => part),
    scrollBack: above.reduce((sum, { height }) => sum + height, 0),
  };
}

export function createScrollBack() {
  let height = 0;
  let scrollY = 0;
  return {
    leaving(tall: number, y: number) {
      height = tall;
      scrollY = y;
    },
    scrolled(y: number) {
      scrollY = y;
    },
    calledOff() {
      height = 0;
    },
    gone(): number | null {
      const to = height > 0 ? Math.max(0, scrollY - height) : null;
      height = 0;
      return to;
    },
  };
}

export function createSettling<T extends { id: string }>(
  clock: SettleClock,
  fold: Fold,
): Settling<T> {
  let current: SettlingSnapshot<T> = { ids: new Set(), looks: new Map(), quiet: true };
  const listeners = new Set<() => void>();
  let cancelWait: (() => void) | null = null;
  let due = 0;
  let folding: { cancel: () => void; cancelCap: () => void } | null = null;
  let foldRun = 0;

  function set(ids: ReadonlySet<string>, looks: ReadonlyMap<string, T>) {
    current = { ids, looks, quiet: ids.size === 0 };
    for (const listener of listeners) listener();
  }

  function callOff() {
    cancelWait?.();
    cancelWait = null;
    if (folding) {
      foldRun++;
      const { cancel, cancelCap } = folding;
      folding = null;
      cancelCap();
      cancel();
    }
  }

  function settle() {
    cancelWait = null;
    const run = ++foldRun;
    const clear = () => {
      if (run !== foldRun) return;
      folding?.cancelCap();
      folding = null;
      set(new Set(), new Map());
    };
    const { done, cancel } = fold();
    folding = { cancel, cancelCap: clock.after(clear, FOLD_AT_MOST_MS) };
    done.then(clear, () => {
      if (run !== foldRun) return;
      folding?.cancelCap();
      folding = null;
    });
  }

  function wait(ms: number) {
    callOff();
    due = clock.now() + ms;
    cancelWait = clock.after(settle, ms);
  }

  function hold(id: string, looks: ReadonlyMap<string, T>) {
    wait(SETTLE_AFTER_MS);
    set(new Set(current.ids).add(id), looks);
  }

  return {
    touch(id, look) {
      hold(id, look ? new Map(current.looks).set(id, look) : current.looks);
    },
    holdForOthers(ids) {
      if (ids.length === 0) return;
      const ms = waitForOthers(cancelWait ? due - clock.now() : null);
      if (ms !== null) wait(ms);
      set(new Set([...current.ids, ...ids]), current.looks);
    },
    stir() {
      if (cancelWait) wait(SETTLE_AFTER_MS);
    },
    letGo(id) {
      const looks = new Map(current.looks);
      looks.delete(id);
      hold(id, looks);
    },
    shown: (items) => items.map((item) => current.looks.get(item.id) ?? item),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => current,
    stop: callOff,
  };
}
