// Which list the overview adds to: the dock's field and the Buy again chips share it. The one picked
// last on this device, or the first list when none was or it's gone.
import type { QueryClient } from "@tanstack/react-query";

import { readStorage, writeStorage } from "@/lib/device-storage.ts";

const KEY = "taskhold-add-list";

export type AddTarget = {
  /** The id picked last on this device, or null */
  picked: () => string | null;
  pick: (listId: string) => void;
  subscribe: (onChange: () => void) => () => void;
};

/** One per query client, so each test (and each app) starts from what the device kept */
const targets = new WeakMap<QueryClient, AddTarget>();

export function addTarget(queryClient: QueryClient): AddTarget {
  const existing = targets.get(queryClient);
  if (existing) return existing;

  let picked = readStorage(KEY);
  const listeners = new Set<() => void>();
  const target: AddTarget = {
    picked: () => picked,
    pick: (listId) => {
      picked = listId;
      writeStorage(KEY, listId);
      for (const listener of listeners) listener();
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
  targets.set(queryClient, target);
  return target;
}

/** The list to add to: the one picked, or the first; undefined with no lists */
export function targetList<List extends { id: string }>(
  lists: readonly List[],
  picked: string | null,
): List | undefined {
  return lists.find((list) => list.id === picked) ?? lists[0];
}
