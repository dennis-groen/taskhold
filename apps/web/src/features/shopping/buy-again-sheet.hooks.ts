import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useWaitingVars } from "@/lib/offline-changes.ts";

import type { BuyAgainSheetOpening, SheetEffect, SheetView } from "./buy-again-sheet.ts";
import { listVisit } from "./list-entry.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { useNowSinceForeground } from "./shopping.hooks.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

/** Runs once React has painted, e.g. to move focus onto something it just rendered */
export function afterPaint(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

/**
 * Holds a transient value for `durationMs` (e.g. a row flash, inline hint, or typing cue) and
 * clears its timer on unmount.
 */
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

/**
 * The Buy again sheet's opening (see buy-again-sheet.ts) for a component: what to draw, kept up
 * with the list, the history, this visit's memory and the opening itself. `onEffect` does what the
 * opening asks of the screen. Hidden rows are forgotten when the page is hidden or goes away.
 */
export function useBuyAgainSheet(
  sheet: BuyAgainSheetOpening,
  onEffect: (effect: SheetEffect) => void,
): SheetView {
  // The React Compiler would keep a view from an earlier render: it reads the list, the history
  // and the memory from outside React, which it can't see. So this works it out on every render.
  "use no memo";
  const queryClient = useQueryClient();
  useQuery(listQuery(sheet.listId));
  useQuery(historyQuery());
  // The panel beside a list can stay up for days
  useNowSinceForeground();
  useWaitingVars(shoppingChanges.add);
  const visit = listVisit(queryClient, sheet.listId);
  useSyncExternalStore(visit.subscribe, visit.snapshot);
  useEffect(() => listVisit(queryClient, sheet.listId).hold(), [queryClient, sheet]);
  const { query } = useSyncExternalStore(sheet.subscribe, sheet.snapshot);
  // Results follow typing a moment later, so the field stays quick while the ranking catches up
  const resultsFor = useDeferredValue(query);

  const handle = useEffectEvent(onEffect);
  useEffect(() => sheet.effects((effect) => handle(effect)), [sheet]);

  useEffect(() => {
    const commit = () => sheet.commitHides();
    const commitWhenHidden = () => {
      // iOS often skips pagehide when a home-screen app is swiped away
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
