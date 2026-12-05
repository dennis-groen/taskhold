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

/** The connection row's state for the shell: whether it shows, what it says, and the sheet's list */
export type ConnectionStatus = {
  phase: RowPhase;
  shown: boolean;
  /** The first stretch offline, in the stronger tint */
  fresh: boolean;
  text: RowSnapshot["text"];
  /** What a screen reader was last told */
  said: string;
  /** Changes still waiting, for the sheet */
  waiting: WaitingChange[];
  online: boolean;
  /** "Try now": sends what's waiting now instead of on the next retry */
  retry: () => void;
};

const CLOCK = {
  now: () => performance.now(),
  after: (run: () => void, ms: number) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/**
 * Whether the device is offline and how many changes wait, as the row in the dock shows it
 * (lib/connection-row.ts decides when it shows and what it says). Call it once, in the shell: the
 * dock's row, the sidebar's card and the sheet share it.
 */
export function useConnectionStatus(): ConnectionStatus {
  const queryClient = useQueryClient();
  const waiting = useWaitingChanges();
  const [store] = useState(() =>
    createRowStore(onlineManager.isOnline(), pendingChanges(queryClient), CLOCK),
  );

  // Follows the connection and the changes waiting, outside React's renders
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

/** Changes waiting to reach the server: the same ones the sheet lists (useWaitingChanges) */
function pendingChanges(queryClient: ReturnType<typeof useQueryClient>): number {
  return queryClient.getMutationCache().findAll({ status: "pending" }).length;
}
