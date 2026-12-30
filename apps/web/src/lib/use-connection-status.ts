import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  createRowStore,
  isFresh,
  isShown,
  type RowPhase,
  type RowSnapshot,
} from "@/lib/connection-row.ts";
import { useWaitingChanges, type WaitingChange } from "@/lib/offline-changes.ts";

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
    createRowStore(onlineManager.isOnline(), pendingChanges(queryClient), CLOCK),
  );

  useEffect(() => {
    const sync = () => store.update(onlineManager.isOnline(), pendingChanges(queryClient));
    sync();
    const stopOnline = onlineManager.subscribe(sync);
    const stopChanges = queryClient.getMutationCache().subscribe(sync);
    return () => {
      stopOnline();
      stopChanges();
      store.stop();
    };
  }, [store, queryClient]);

  const { row, now, text, said } = useSyncExternalStore(store.subscribe, store.getSnapshot);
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

function pendingChanges(queryClient: ReturnType<typeof useQueryClient>): number {
  return queryClient.getMutationCache().findAll({ status: "pending" }).length;
}
