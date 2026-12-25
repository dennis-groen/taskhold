// Keeps the signed-in person's lists, chores and to-dos on the device, together with the changes
// they made that haven't reached the server yet. A tick made in a supermarket without signal is
// then still there, and still sent, after the installed app is closed and opened again.
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from "@tanstack/query-persist-client-core";
import type { DehydrateOptions, Mutation, Query, QueryClient } from "@tanstack/react-query";

import { isUnreachable } from "./api.ts";
import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";
import { AREAS } from "./offline-changes.ts";
import { photoStore } from "./photo-store.ts";
import { forgetPushDevice } from "./push-device.ts";

const STORAGE_KEY = "taskhold:offline-cache";

// Bump when the shape of cached data or of a change's variables changes, so an older copy is
// dropped instead of being shown or sent
const VERSION = "2";

/** After this long without the app being used, a saved copy is dropped instead of restored */
const MAX_AGE = Temporal.Duration.from({ days: 7 });

// Saving is batched, since one tap changes the cache several times. Hiding the app saves at once.
const SAVE_DELAY = Temporal.Duration.from({ milliseconds: 500 });

// Who is signed in and the household's member names, kept with the lists (keepForOffline) so the
// app can open them without a connection
const KEPT = "kept";

// What other members can see too, the person's own to-dos, and what keepForOffline keeps: what the
// app shows on its pages. Nothing else (reminder settings, the invite code) is saved.
const SAVED_AREAS = new Set<unknown>([...AREAS, KEPT]);

/** Something the app needs to open offline, besides the lists themselves */
export type Kept = "viewer" | "household";

/**
 * Saves the areas' data, and the changes still waiting for a connection. One whose request is on
 * its way is saved only when it's idempotent (see ChangeMeta in offline-changes.ts), because
 * nobody can tell whether a request the app was closed during reached the server.
 */
export const dehydrateOptions: DehydrateOptions = {
  shouldDehydrateQuery: (query: Query) =>
    query.state.data !== undefined &&
    // A refresh that got no answer (a weak signal) counts as failed while the data is still there,
    // and that's exactly when the copy is needed. The API turning it down (a deleted list) isn't.
    (query.state.status === "success" || isUnreachable(query.state.error)) &&
    SAVED_AREAS.has(query.queryKey[0]) &&
    // A photo can't be saved as JSON; photo-store.ts keeps photos
    !(query.state.data instanceof Blob),
  shouldDehydrateMutation: (mutation: Mutation) =>
    mutation.state.status === "pending" &&
    (mutation.state.isPaused || mutation.meta?.idempotent === true),
};

/** Forgets that a refresh failed: what's restored is the data, and opening its page tries again */
function asLoaded(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) => ({
        ...query,
        state: {
          ...query.state,
          status: "success" as const,
          error: null,
          fetchFailureCount: 0,
          fetchFailureReason: null,
        },
      })),
    },
  };
}

/**
 * Marks every saved change as waiting, so `resumePausedMutations` sends it after a restore. One
 * whose request was on its way when the app closed would otherwise count as running forever.
 */
export function asWaiting(client: PersistedClient): PersistedClient {
  const { mutations } = client.clientState;
  return {
    ...client,
    clientState: {
      ...client.clientState,
      mutations: mutations.map((mutation) => ({
        ...mutation,
        state: { ...mutation.state, isPaused: true },
      })),
    },
  };
}

/** Saves to localStorage, which is synchronous, so a save while the app is being hidden finishes */
function createPersister(): Persister & { flush: () => void; discard: () => void } {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    const client = asLoaded(asWaiting(pending));
    pending = null;
    // Storage full or switched off: the app works as before, it just won't keep waiting changes across a restart
    writeStorage(STORAGE_KEY, JSON.stringify(client));
  }

  /** Forgets a save that hasn't happened yet, leaving what's stored alone */
  function discard() {
    clearTimeout(timer);
    timer = undefined;
    pending = null;
  }

  return {
    persistClient(client) {
      pending = client;
      timer ??= setTimeout(flush, SAVE_DELAY.total("milliseconds"));
    },
    restoreClient() {
      const saved = readStorage(STORAGE_KEY);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written by flush above; VERSION guards the shape
      return saved === null ? undefined : (JSON.parse(saved) as PersistedClient);
    },
    removeClient() {
      discard();
      removeStorage(STORAGE_KEY);
    },
    flush,
    discard,
  };
}

const persister = createPersister();

let current: {
  userId: string;
  queryClient: QueryClient;
  ready: Promise<void>;
  stop: () => void;
} | null = null;

/**
 * Restores what was saved for this person, keeps saving from then on, and sends the changes that
 * were waiting. Called every time the app checks who is signed in; only the first call for a
 * person does anything. Nobody signed in, or someone else, drops the saved copy and the cache, so
 * one person's data and changes never reach the next person to use the device.
 *
 * Pass `reachable: false` when the server gave no answer: the waiting changes then stay waiting
 * until a later call without it.
 *
 * Resolves once the restore is done, so pages load from the restored cache.
 */
export function openOfflineCache(
  queryClient: QueryClient,
  userId: string | null,
  { reachable = true }: { reachable?: boolean } = {},
): Promise<void> {
  if (current?.userId === userId) {
    // Opened from the saved copy while the server couldn't be reached: now it can, so what was
    // held back is sent. Does nothing when no change is waiting.
    if (reachable) void current.ready.then(() => queryClient.resumePausedMutations());
    return current.ready;
  }
  // Signed out from another device, the session ended, or someone else signed in: the last person's
  // reminders, private to-dos among them, mustn't go on showing here
  const owner = current?.userId ?? savedFor();
  if (userId === null || (owner !== null && owner !== userId)) void forgetPushDevice();
  if (current) forgetOfflineCache(queryClient);
  // The photos kept with the copy belong to whoever it was saved for: nobody signed in, someone
  // else, or no copy left to go with them (expired) all drop them
  if (savedFor() !== userId) void photoStore.clear();
  if (userId === null) {
    persister.removeClient();
    return Promise.resolve();
  }

  // Kept things have no page to keep them alive in memory; they stay until the cache is cleared.
  // Set before the restore, which builds its queries with these defaults.
  queryClient.setQueryDefaults([KEPT], { gcTime: Infinity });

  // The saved copy is only restored for the person it was saved for
  const buster = `${VERSION}:${userId}`;
  let stopped = false;
  let unsubscribe: (() => void) | undefined;

  const ready = persistQueryClientRestore({
    queryClient,
    persister,
    buster,
    maxAge: MAX_AGE.total("milliseconds"),
  })
    // An unreadable copy has been removed already; start empty
    .catch(() => {})
    .then(() => {
      if (stopped) return;
      unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        buster,
        dehydrateOptions,
      });
      // Does nothing while offline; React Query sends them when the connection is back. Held
      // back while the server can't be reached: they'd be sent to nothing.
      if (reachable) void queryClient.resumePausedMutations();
    });

  current = {
    userId,
    queryClient,
    ready,
    stop: () => {
      stopped = true;
      unsubscribe?.();
    },
  };
  return ready;
}

/**
 * Opens the saved copy without asking the server who is signed in, for when it can't be reached:
 * the copy is for whoever was signed in when it was saved. The next successful check goes through
 * `openOfflineCache`, which drops it if that's someone else or nobody by then.
 *
 * Resolves once the restore is done. Nothing is restored when nothing (or an expired copy) is saved.
 */
export async function openSavedCopy(queryClient: QueryClient): Promise<void> {
  const userId = current?.userId ?? savedFor();
  if (userId) await openOfflineCache(queryClient, userId, { reachable: false });
}

/** The person the saved copy belongs to, read from its buster */
function savedFor(): string | null {
  return ownerOf(readStorage(STORAGE_KEY));
}

/** The person a saved copy (as stored) belongs to, read from its buster */
function ownerOf(saved: string | null): string | null {
  try {
    if (saved === null) return null;
    const parsed: unknown = JSON.parse(saved);
    const buster =
      typeof parsed === "object" && parsed !== null && "buster" in parsed ? parsed.buster : null;
    const prefix = `${VERSION}:`;
    if (typeof buster !== "string" || !buster.startsWith(prefix)) return null;
    return buster.slice(prefix.length) || null;
  } catch {
    // Unreadable
    return null;
  }
}

/**
 * Another tab signed out, or signed in as someone else, and removed or replaced the saved copy.
 * This tab still holds the last person's data and keeps saving it, which would put it back for
 * the next person. So it stops, drops it, and starts again to find out who is signed in now.
 */
function followOtherTab(event: StorageEvent) {
  // A null key means the other tab cleared all of storage
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  if (!current || ownerOf(event.newValue) === current.userId) return;
  const { queryClient } = current;
  current.stop();
  current = null;
  // Not removeClient: what's stored now belongs to the other tab
  persister.discard();
  queryClient.clear();
  location.reload();
}

/**
 * Keeps something with the saved copy, for the person it belongs to, so the app can open without a
 * connection. Only for what the signed-in person can see in the app anyway. Call after
 * `openOfflineCache`, so it's saved under the right person.
 */
export function keepForOffline(queryClient: QueryClient, name: Kept, data: unknown): void {
  const queryKey = [KEPT, name];
  // Unchanged on most checks; skipping those saves rewriting the copy on every page change
  if (JSON.stringify(queryClient.getQueryData(queryKey)) === JSON.stringify(data)) return;
  queryClient.setQueryData(queryKey, data);
}

/**
 * What `keepForOffline` kept, as restored from the device or kept since. Its shape is what the
 * caller kept; VERSION guards it across app versions.
 */
export function keptForOffline(queryClient: QueryClient, name: Kept): unknown {
  return queryClient.getQueryData([KEPT, name]);
}

/**
 * Drops the saved copy and everything in memory, including changes still waiting, and the photos
 * kept with them (photo-store.ts). For signing out.
 */
export function forgetOfflineCache(queryClient: QueryClient): void {
  current?.stop();
  current = null;
  queryClient.clear();
  persister.removeClient();
  void photoStore.clear();
}

// Closing the app, or switching away from it, saves straight away instead of after the delay
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persister.flush();
  });
  window.addEventListener("pagehide", persister.flush);
}

// Other tabs of the app share the saved copy; `storage` fires here when one of them changes it
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", followOtherTab);
}
