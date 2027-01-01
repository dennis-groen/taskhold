import { createSettling, type SettleClock } from "@taskhold/core/lib/settling.ts";
import { useEffect, useState, useSyncExternalStore } from "react";

const CLOCK: SettleClock = {
  now: () => performance.now(),
  after: (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

const foldAtOnce = () => ({ done: Promise.resolve(), cancel: () => {} });

export function useSettlingRows() {
  const [store] = useState(() => createSettling(CLOCK, foldAtOnce));
  const { ids, quiet } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => store.stop, [store]);
  return {
    settling: ids,
    quiet,
    touched: (itemId: string) => store.touch(itemId),
    holdForOthers: store.holdForOthers,
    stir: store.stir,
  };
}
