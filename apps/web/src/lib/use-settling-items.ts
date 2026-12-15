import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";

import { createSettling, LEAVE, type Fold, type SettleClock } from "./settling.ts";

const browserClock: SettleClock = {
  after: (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/**
 * Rows this person just ticked off, held in place for a moment before they fold away together
 * (the rules are in `settling.ts`). This plugs in the browser's clock and a Web Animations fold.
 *
 * Put `listRef` on the list, and `data-settling` on rows whose id is in `settling`. A part of
 * the list marked `data-settle-group` (a category with its heading) folds away as one when every
 * row in it is leaving. `touched` holds a row (in a look of its own, if given: `shown` puts it in
 * place of the item) and `letGo` drops that look.
 */
export function useSettlingItems<T extends { id: string } = { id: string }>() {
  // One store per mount, with the list it folds
  const [{ store, listRef, rows }] = useState(() => {
    const list: RefObject<HTMLDivElement | null> = { current: null };
    const fold = rowFold(list);
    return { store: createSettling<T>(browserClock, fold.fold), listRef: list, rows: fold };
  });
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => store.stop, [store]);

  // Folded rows keep their folded look until the list has updated, so they don't flash back
  // before they go. Most are gone by then. One that stays where it was (a repeating chore whose
  // next date is in the same group) would stay folded for good, so the look is dropped here,
  // after the update and before the browser paints.
  useLayoutEffect(() => {
    if (snapshot.quiet) rows.dropFolded();
  }, [snapshot, rows]);

  return {
    settling: snapshot.ids,
    quiet: snapshot.quiet,
    touched: store.touch,
    letGo: store.letGo,
    shown: store.shown,
    isHeld: (id: string) => snapshot.looks.has(id),
    listRef,
  };
}

/**
 * Folds the leaving rows of the list away with Web Animations; at once when there's nothing to
 * fold, the page is hidden, or reduced motion is on. `dropFolded` takes the folded look off rows
 * once the list has moved them.
 */
function rowFold(list: { readonly current: HTMLElement | null }): {
  fold: Fold;
  dropFolded: () => void;
} {
  let leaving: Animation[] = [];
  function dropFolded() {
    for (const animation of leaving) animation.cancel();
    leaving = [];
  }
  function fold(): ReturnType<Fold> {
    const parts = leavingParts(list.current);
    const animate =
      parts.length > 0 &&
      document.visibilityState === "visible" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate) return { done: Promise.resolve(), cancel: () => {} };
    leaving = parts.map((part) =>
      part.animate(
        [
          // Rows have a minimum height, so that has to fold too
          { height: `${part.offsetHeight}px`, minHeight: "0px", opacity: 1 },
          // The text fades a little before the row has folded, so nothing overlaps
          { opacity: 0, offset: 0.7 },
          { height: "0px", minHeight: "0px", opacity: 0 },
        ],
        { ...LEAVE, fill: "forwards" },
      ),
    );
    return {
      done: Promise.all(leaving.map((animation) => animation.finished)).then(() => {}),
      // A tap while rows fold away puts them back
      cancel: dropFolded,
    };
  }
  return { fold, dropFolded };
}

/** The ticked rows that fold away, with a whole group in place of its rows when all of them go */
function leavingParts(list: HTMLElement | null): HTMLElement[] {
  if (!list) return [];
  const parts: HTMLElement[] = [];
  for (const group of list.querySelectorAll<HTMLElement>("[data-settle-group]")) {
    const rows = [...group.querySelectorAll<HTMLElement>("li")];
    if (rows.length > 0 && rows.every(isLeaving)) parts.push(group);
    else parts.push(...rows.filter(isLeaving));
  }
  return parts;
}

function isLeaving(row: HTMLElement): boolean {
  return row.dataset.settling === "checked";
}
