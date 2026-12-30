import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from "@tanstack/query-persist-client-core";
import type { DehydrateOptions, Mutation, Query, QueryClient } from "@tanstack/react-query";

import { isUnreachable } from "./api.ts";
import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";
import { AREAS, forgetEverything } from "./offline-changes.ts";
import { photoStore } from "./photo-store.ts";
import { forgetPushDevice } from "./push-device.ts";

const STORAGE_KEY = "taskhold:offline-cache";

const VERSION = "2";

const MAX_AGE = Temporal.Duration.from({ days: 7 });

const SAVE_DELAY = Temporal.Duration.from({ milliseconds: 500 });

const KEPT = "kept";

const SAVED_AREAS = new Set<unknown>([...AREAS, KEPT]);

export type Kept = "viewer" | "household";

export const dehydrateOptions: DehydrateOptions = {
  shouldDehydrateQuery: (query: Query) =>
    query.state.data !== undefined &&
    (query.state.status === "success" || isUnreachable(query.state.error)) &&
    SAVED_AREAS.has(query.queryKey[0]) &&
    !(query.state.data instanceof Blob),
  shouldDehydrateMutation: (mutation: Mutation) =>
    mutation.state.status === "pending" &&
    (mutation.state.isPaused || mutation.meta?.idempotent === true),
};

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

const parseSavedClient: (saved: string) => PersistedClient = JSON.parse;

function createPersister(): Persister & { flush: () => void; discard: () => void } {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    const client = asLoaded(asWaiting(pending));
    pending = null;
    writeStorage(STORAGE_KEY, JSON.stringify(client));
  }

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
      return saved === null ? undefined : parseSavedClient(saved);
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

export function openOfflineCache(
  queryClient: QueryClient,
  userId: string | null,
  { reachable = true }: { reachable?: boolean } = {},
): Promise<void> {
  if (current?.userId === userId) {
    if (reachable) void current.ready.then(() => queryClient.resumePausedMutations());
    return current.ready;
  }
  const owner = current?.userId ?? savedFor();
  if (userId === null || (owner !== null && owner !== userId)) void forgetPushDevice();
  if (current) forgetOfflineCache(queryClient);
  if (savedFor() !== userId) void photoStore.clear();
  if (userId === null) {
    persister.removeClient();
    return Promise.resolve();
  }

  queryClient.setQueryDefaults([KEPT], { gcTime: Infinity });

  const buster = `${VERSION}:${userId}`;
  let stopped = false;
  let unsubscribe: (() => void) | undefined;

  const ready = persistQueryClientRestore({
    queryClient,
    persister,
    buster,
    maxAge: MAX_AGE.total("milliseconds"),
  })
    .catch(() => {})
    .then(() => {
      if (stopped) return;
      unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        buster,
        dehydrateOptions,
      });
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

export async function openSavedCopy(queryClient: QueryClient): Promise<void> {
  const userId = current?.userId ?? savedFor();
  if (userId) await openOfflineCache(queryClient, userId, { reachable: false });
}

function savedFor(): string | null {
  return ownerOf(readStorage(STORAGE_KEY));
}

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
    return null;
  }
}

function followOtherTab(event: StorageEvent) {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  if (!current || ownerOf(event.newValue) === current.userId) return;
  const { queryClient } = current;
  current.stop();
  current = null;
  persister.discard();
  forgetEverything(queryClient);
  location.reload();
}

export function keepForOffline(queryClient: QueryClient, name: Kept, data: unknown): void {
  const queryKey = [KEPT, name];
  if (JSON.stringify(queryClient.getQueryData(queryKey)) === JSON.stringify(data)) return;
  queryClient.setQueryData(queryKey, data);
}

export function keptForOffline(queryClient: QueryClient, name: Kept): unknown {
  return queryClient.getQueryData([KEPT, name]);
}

export function forgetOfflineCache(queryClient: QueryClient): void {
  current?.stop();
  current = null;
  forgetEverything(queryClient);
  persister.removeClient();
  void photoStore.clear();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persister.flush();
  });
  window.addEventListener("pagehide", persister.flush);
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", followOtherTab);
}
