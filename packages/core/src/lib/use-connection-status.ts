import {
  onlineManager,
  useQueryClient,
  type MutationStatus,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useState, useSyncExternalStore } from "react";

import {
  createRowStore,
  isFresh,
  isShown,
  type RowPhase,
  type RowSnapshot,
  type RowStore,
} from "./connection-row.ts";
import { useWaitingChanges, type WaitingChange } from "./offline-changes.ts";

export type ConnectionStatus = {
  phase: RowPhase;
  shown: boolean;
  fresh: boolean;
  text: RowSnapshot["text"];
  said: string;
  waiting: WaitingChange[];
  online: boolean;
  retry: () => void;
};

const CLOCK = {
  now: () => performance.now(),
  after: (run: () => void, ms: number) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export function useConnectionStatus(): ConnectionStatus {
  const queryClient = useQueryClient();
  const waiting = useWaitingChanges();
  const [store] = useState(() =>
    createRowStore(onlineManager.isOnline(), countChanges(queryClient, "pending"), CLOCK),
  );

  const subscribe = useCallback(
    (onChange: () => void) => {
      const unsubscribe = store.subscribe(onChange);
      const stopFollowing = followChanges(queryClient, store);
      return () => {
        stopFollowing();
        store.stop();
        unsubscribe();
      };
    },
    [store, queryClient],
  );
  const { row, now, text, said } = useSyncExternalStore(subscribe, store.getSnapshot);
  return {
    phase: row.phase,
    shown: isShown(row),
    fresh: isFresh(row, now),
    text,
    said,
    waiting,
    online: row.online,
    retry: () => {
      store.retry();
      void queryClient.resumePausedMutations();
    },
  };
}

export function followChanges(queryClient: QueryClient, store: RowStore): () => void {
  let dropped = 0;
  const sync = () =>
    store.update({
      online: onlineManager.isOnline(),
      waiting: countChanges(queryClient, "pending"),
      failed: countChanges(queryClient, "error") + dropped,
    });
  sync();
  const stopOnline = onlineManager.subscribe(sync);
  const stopChanges = queryClient.getMutationCache().subscribe(({ type, mutation }) => {
    if (type === "removed" && mutation.state.status === "pending") dropped++;
    sync();
  });
  return () => {
    stopOnline();
    stopChanges();
  };
}

function countChanges(queryClient: QueryClient, status: MutationStatus): number {
  return queryClient.getMutationCache().findAll({ status }).length;
}
