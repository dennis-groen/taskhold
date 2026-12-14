// Deleting a chore deletes its history too, so Undo can't make it again the way it does a to-do.
// Instead the delete waits: the chores leave the screen at once, and the delete is sent only once
// the Undo toast closes without Undo (docs/adr/0001-chore-deletes-wait-for-the-undo-window.md).
// The chores held belong to a QueryClient, like the rest of the chores' state. chore-commands.ts
// is the only reader: it decides when to hold, and which chores are on screen.
import type { QueryClient } from "@tanstack/react-query";

import { offerUndo } from "@/lib/feedback.ts";

type HeldStore = { ids: ReadonlySet<string>; listeners: Set<() => void> };

const stores = new WeakMap<QueryClient, HeldStore>();

function storeOf(queryClient: QueryClient): HeldStore {
  let store = stores.get(queryClient);
  if (!store) {
    store = { ids: new Set(), listeners: new Set() };
    stores.set(queryClient, store);
  }
  return store;
}

function setHeld(queryClient: QueryClient, ids: readonly string[], held: boolean) {
  const store = storeOf(queryClient);
  // A new set each time, so a snapshot read earlier never changes under its reader
  const next = new Set(store.ids);
  for (const id of ids) {
    if (held) next.add(id);
    else next.delete(id);
  }
  store.ids = next;
  for (const listener of store.listeners) listener();
}

/** The ids of the chores waiting out their Undo before they're deleted. The same set until one changes. */
export function heldIds(queryClient: QueryClient): ReadonlySet<string> {
  return storeOf(queryClient).ids;
}

/** Calls `onChange` whenever the held chores change; returns the function that stops it */
export function subscribeHeld(queryClient: QueryClient, onChange: () => void): () => void {
  const { listeners } = storeOf(queryClient);
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/**
 * Takes the chores off the screen and offers Undo. `send` deletes them once the toast closes
 * without Undo; they're let go of once that's saved, or rolled back by the change.
 */
export function holdForUndo(
  queryClient: QueryClient,
  ids: readonly string[],
  message: string,
  send: () => Promise<unknown>,
): void {
  if (ids.length === 0) return;
  const release = () => setHeld(queryClient, ids, false);
  setHeld(queryClient, ids, true);
  offerUndo(message, release, {
    onCommit: () => {
      // Offline, this waits for a connection; they stay off the screen meanwhile
      send()
        .catch(() => {})
        .finally(release);
    },
  });
}
