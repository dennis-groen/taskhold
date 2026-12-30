import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { offerUndo } from "@/lib/feedback.ts";

type HeldStore = {
  ids: ReadonlySet<string>;
  listeners: Set<() => void>;
  commits: Set<() => void>;
};

export type UndoHold = ReturnType<typeof createUndoHold>;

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
    const next = new Set(store.ids);
    for (const id of ids) {
      if (held) next.add(id);
      else next.delete(id);
    }
    store.ids = next;
    for (const listener of store.listeners) listener();
  }

  return {
    ids: (queryClient: QueryClient): ReadonlySet<string> => storeOf(queryClient).ids,

    watch(queryClient: QueryClient, onChange: () => void): () => void {
      const { listeners } = storeOf(queryClient);
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },

    onScreen<Row extends { id: string }>(queryClient: QueryClient, rows: Row[]): Row[] {
      return without(rows, storeOf(queryClient).ids);
    },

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
        if (!store.commits.delete(commit)) return;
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

    commitNow(queryClient: QueryClient): void {
      for (const commit of storeOf(queryClient).commits) commit();
    },
  };
}

export function useOnScreen<Row extends { id: string }>(hold: UndoHold, rows: Row[]): Row[] {
  const queryClient = useQueryClient();
  const held = useSyncExternalStore(
    (onChange) => hold.watch(queryClient, onChange),
    () => hold.ids(queryClient),
  );
  return without(rows, held);
}

function without<Row extends { id: string }>(rows: Row[], held: ReadonlySet<string>): Row[] {
  return rows.some((row) => held.has(row.id)) ? rows.filter((row) => !held.has(row.id)) : rows;
}
