// For what an Undo can't make again: deleting a chore takes its history, and moving a to-do to
// Chores shows it to the household. Instead the change waits: its rows leave the screen at once,
// and it's sent only once the Undo toast closes without Undo
// (docs/adr/0001-chore-deletes-wait-for-the-undo-window.md). The data on the device isn't touched
// until then, so Undo, or closing the app, leaves everything as it was.
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { offerUndo } from "@/lib/feedback.ts";

type HeldStore = {
  ids: ReadonlySet<string>;
  listeners: Set<() => void>;
  /** Sends what each Undo on offer holds back */
  commits: Set<() => void>;
};

export type UndoHold = ReturnType<typeof createUndoHold>;

/** One per kind of change that waits. What's held belongs to a QueryClient, like the data. */
export function createUndoHold() {
  const stores = new WeakMap<QueryClient, HeldStore>();

  function storeOf(queryClient: QueryClient): HeldStore {
    let store = stores.get(queryClient);
    if (!store) {
      store = { ids: new Set(), listeners: new Set(), commits: new Set() };
      stores.set(queryClient, store);
    }
    return store;
  }

  function setHeld(store: HeldStore, ids: readonly string[], held: boolean) {
    // A new set each time, so a snapshot read earlier never changes under its reader
    const next = new Set(store.ids);
    for (const id of ids) {
      if (held) next.add(id);
      else next.delete(id);
    }
    store.ids = next;
    for (const listener of store.listeners) listener();
  }

  return {
    /** The ids held on this client: waiting out their Undo, or to be saved. A new set only when that changes. */
    ids: (queryClient: QueryClient): ReadonlySet<string> => storeOf(queryClient).ids,

    /** Calls `onChange` whenever the held ids change; returns the function that stops it */
    watch(queryClient: QueryClient, onChange: () => void): () => void {
      const { listeners } = storeOf(queryClient);
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },

    /**
     * `rows` without the held ones, so a refetch meanwhile doesn't bring them back. The same array
     * when none of them are held, so renders stay stable.
     */
    onScreen<Row extends { id: string }>(queryClient: QueryClient, rows: Row[]): Row[] {
      return without(rows, storeOf(queryClient).ids);
    },

    /**
     * Takes the rows off the screen and offers Undo. `send` runs once the toast closes without
     * Undo; they're let go of once that's saved, or rolled back by the change.
     */
    hold(
      queryClient: QueryClient,
      ids: readonly string[],
      { message, detail }: { message: string; detail?: string },
      send: () => Promise<unknown>,
    ): void {
      if (ids.length === 0) return;
      const store = storeOf(queryClient);
      const release = () => setHeld(store, ids, false);
      const commit = () => {
        // Sent already, by commitNow
        if (!store.commits.delete(commit)) return;
        // Offline, this waits for a connection; they stay off the screen meanwhile
        send()
          .catch(() => {})
          .finally(release);
      };
      store.commits.add(commit);
      setHeld(store, ids, true);
      const undo = () => {
        if (store.commits.delete(commit)) release();
      };
      offerUndo(message, undo, { detail, onCommit: commit });
    },

    /** Sends what's waiting out its Undo now, before a change that would act on the same rows */
    commitNow(queryClient: QueryClient): void {
      for (const commit of storeOf(queryClient).commits) commit();
    },
  };
}

/** `rows` without the ones `hold` keeps off the screen, following it as that changes */
export function useOnScreen<Row extends { id: string }>(hold: UndoHold, rows: Row[]): Row[] {
  const queryClient = useQueryClient();
  const held = useSyncExternalStore(
    (onChange) => hold.watch(queryClient, onChange),
    () => hold.ids(queryClient),
  );
  // Handed the ids: React Compiler only works the rows out again when something passed in changes
  return without(rows, held);
}

function without<Row extends { id: string }>(rows: Row[], held: ReadonlySet<string>): Row[] {
  return rows.some((row) => held.has(row.id)) ? rows.filter((row) => !held.has(row.id)) : rows;
}
