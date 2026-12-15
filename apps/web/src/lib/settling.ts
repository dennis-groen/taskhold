/**
 * Rows this person just ticked off (shopping items, chores, to-dos) stay where they are, crossed
 * out, until they stop tapping for a moment, then fold away together: to the cart, or to Done. A
 * wrong tick can be taken back where it is, and rows don't shift under the next tap. A row can be
 * held in a look of its own while it settles: a chore ticked off looks done in its old place.
 *
 * The timing is judged on a clock passed in, and the fold is an adapter: `use-settling-items.ts`
 * plugs in `setTimeout` and Web Animations, and the tests a fake clock and fold.
 */

/** How long after the last tap ticked rows stay put before moving to where done things go */
export const SETTLE_AFTER_MS = 2_500;

/** How long settled rows take to fold away, so it's clear where they went */
export const LEAVE = { duration: 300, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };

/** A browser pauses animations in a hidden page; the rows move on after this regardless */
const FOLD_AT_MOST_MS = LEAVE.duration + 200;

export type SettleClock = {
  /** Runs `run` after `ms`; returns what cancels it */
  after: (run: () => void, ms: number) => () => void;
};

/** Folds the settling rows away. Resolves when done; `cancel` stops it (a new tap). */
export type Fold = () => { done: Promise<void>; cancel: () => void };

export type SettlingSnapshot<T> = {
  /** Ids held in place right now */
  ids: ReadonlySet<string>;
  /** The look each held row keeps while it settles (chores: done, in its old place) */
  looks: ReadonlyMap<string, T>;
  /** No tick is settling on this device */
  quiet: boolean;
};

export type Settling<T extends { id: string }> = {
  /**
   * A tick or untick: holds the row (in `look`, if given) and restarts the wait. An untick holds
   * it too: the list only learns it's unticked a moment later, and letting go first would flash
   * it into the cart. A look given earlier stays when a later touch gives none.
   */
  touch: (id: string, look?: T) => void;
  /** Undo or a failed change: drops the held look, keeps the row held until the wait ends */
  letGo: (id: string) => void;
  /** `items` as they show: a held look in place of the item it holds */
  shown: (items: readonly T[]) => T[];
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SettlingSnapshot<T>;
  /** Stops its timer and any fold */
  stop: () => void;
};

export function createSettling<T extends { id: string }>(
  clock: SettleClock,
  fold: Fold,
): Settling<T> {
  let current: SettlingSnapshot<T> = { ids: new Set(), looks: new Map(), quiet: true };
  const listeners = new Set<() => void>();
  let cancelWait: (() => void) | null = null;
  let folding: { cancel: () => void; cancelCap: () => void } | null = null;
  // Bumped whenever a fold is called off, so one that settles late changes nothing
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
      // Cancelled by another tap, which starts a new wait; or failed, and the rows stay held
      if (run !== foldRun) return;
      folding?.cancelCap();
      folding = null;
    });
  }

  function hold(id: string, looks: ReadonlyMap<string, T>) {
    // A tap while rows fold away puts them back and waits again
    callOff();
    cancelWait = clock.after(settle, SETTLE_AFTER_MS);
    set(new Set(current.ids).add(id), looks);
  }

  return {
    touch(id, look) {
      hold(id, look ? new Map(current.looks).set(id, look) : current.looks);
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
