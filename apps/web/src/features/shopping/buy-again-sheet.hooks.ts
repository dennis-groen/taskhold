import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useWaitingVars } from "@taskhold/core/lib/offline-changes.ts";

import type {
  BuyAgainSheetOpening,
  SheetEffect,
  SheetView,
} from "@taskhold/core/features/shopping/buy-again-sheet.ts";
import { listVisit } from "@taskhold/core/features/shopping/list-entry.ts";
import { shoppingChanges } from "@taskhold/core/features/shopping/shopping.changes.ts";
import { useNowSinceForeground } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { historyQuery, listQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";

export function afterPaint(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

export function useTimedValue<T>(durationMs: number): {
  value: T | null;
  show: (next: T) => void;
  clear: () => void;
} {
  const [value, setValue] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function show(next: T) {
    setValue(next);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setValue(null), durationMs);
  }

  function clear() {
    clearTimeout(timerRef.current);
    setValue(null);
  }

  return { value, show, clear };
}

export function useBuyAgainSheet(
  sheet: BuyAgainSheetOpening,
  onEffect: (effect: SheetEffect) => void,
): SheetView {
  // https://react.dev/reference/react-compiler/directives/use-no-memo
  "use no memo";
  const queryClient = useQueryClient();
  useQuery(listQuery(sheet.listId));
  useQuery(historyQuery());
  useNowSinceForeground();
  useWaitingVars(shoppingChanges.add);
  const visit = listVisit(queryClient, sheet.listId);
  useSyncExternalStore(visit.subscribe, visit.snapshot);
  useEffect(() => listVisit(queryClient, sheet.listId).hold(), [queryClient, sheet]);
  const { query } = useSyncExternalStore(sheet.subscribe, sheet.snapshot);
  const resultsFor = useDeferredValue(query);

  const handle = useEffectEvent(onEffect);
  useEffect(() => sheet.effects((effect) => handle(effect)), [sheet]);

  useEffect(() => {
    const commit = () => sheet.commitHides();
    const commitWhenHidden = () => {
      // https://bugs.webkit.org/show_bug.cgi?id=199854
      if (document.visibilityState === "hidden") commit();
    };
    window.addEventListener("pagehide", commit);
    document.addEventListener("visibilitychange", commitWhenHidden);
    return () => {
      window.removeEventListener("pagehide", commit);
      document.removeEventListener("visibilitychange", commitWhenHidden);
      commit();
    };
  }, [sheet]);

  return sheet.view(resultsFor);
}
