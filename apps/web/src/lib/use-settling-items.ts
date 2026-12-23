import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";

import {
  createScrollBack,
  createSettling,
  LEAVE,
  splitAtViewTop,
  type Fold,
  type SettleClock,
} from "./settling.ts";

const browserClock: SettleClock = {
  now: () => performance.now(),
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
 *
 * `steady` is for a list whose rows leave it for good (a shopping list's aisles): a press or a
 * scroll restarts the wait, and rows that go from above the view don't pull it up. It needs a
 * CompactHeader on the page, whose measured edge says where the view starts.
 */
export function useSettlingItems<T extends { id: string } = { id: string }>({
  steady = false,
}: { steady?: boolean } = {}) {
  // One store per mount, with the list it folds
  const [{ store, listRef, rows }] = useState(() => {
    const list: RefObject<HTMLDivElement | null> = { current: null };
    const fold = rowFold(list, steady);
    return { store: createSettling<T>(browserClock, fold.fold), listRef: list, rows: fold };
  });
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => store.stop, [store]);

  useEffect(() => {
    if (!steady) return () => {};
    const scrolled = () => {
      rows.scrolled();
      store.stir();
    };
    window.addEventListener("pointerdown", store.stir, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", store.stir);
      window.removeEventListener("scroll", scrolled);
    };
  }, [steady, store, rows]);

  // Folded rows keep their folded look until the list has updated, so they don't flash back
  // before they go. Most are gone by then. One that stays where it was (a repeating chore whose
  // next date is in the same group) would stay folded for good, so the look is dropped here,
  // after the update and before the browser paints.
  useLayoutEffect(() => {
    if (snapshot.quiet) rows.settled();
  }, [snapshot, rows]);

  return {
    settling: snapshot.ids,
    quiet: snapshot.quiet,
    touched: store.touch,
    holdForOthers: store.holdForOthers,
    letGo: store.letGo,
    shown: store.shown,
    isHeld: (id: string) => snapshot.looks.has(id),
    listRef,
  };
}

/**
 * Folds the leaving rows of the list away with Web Animations; at once when there's nothing to
 * fold, the page is hidden, or reduced motion is on. `settled` takes the folded look off rows once
 * the list has moved them. `steady`, rows hidden above the view go without the fold and `settled`
 * scrolls the page back by their height, since iOS Safari has no scroll anchoring.
 */
function rowFold(
  list: { readonly current: HTMLElement | null },
  steady: boolean,
): {
  fold: Fold;
  settled: () => void;
  /** The page scrolled: a flick during the fold counts towards where it goes back to */
  scrolled: () => void;
} {
  let leaving: Animation[] = [];
  const scrollBack = createScrollBack();
  function dropFolded() {
    for (const animation of leaving) animation.cancel();
    leaving = [];
  }
  function settled() {
    dropFolded();
    // scrollTo, not scrollBy: at the foot of the page the browser has already clamped it
    const top = scrollBack.gone();
    if (top !== null) window.scrollTo({ top, behavior: "instant" });
  }
  function fold(): ReturnType<Fold> {
    const all = leavingParts(list.current);
    const split = steady
      ? splitAtViewTop(
          all.map((part) => ({
            part,
            top: part.getBoundingClientRect().top,
            height: part.offsetHeight,
          })),
          visibleTop(),
        )
      : { fold: all, scrollBack: 0 };
    scrollBack.leaving(split.scrollBack, window.scrollY);
    const animate =
      split.fold.length > 0 &&
      document.visibilityState === "visible" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate) return { done: Promise.resolve(), cancel: () => scrollBack.calledOff() };
    leaving = split.fold.map((part) =>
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
      cancel: () => {
        scrollBack.calledOff();
        dropFolded();
      },
    };
  }
  return { fold, settled, scrolled: () => scrollBack.scrolled(window.scrollY) };
}

/** Where what you can see starts: under the stuck header and a pinned aisle label */
export function visibleTop(): number {
  const style = getComputedStyle(document.documentElement);
  const px = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return px("--compact-header-bottom") + px("--aisle-label-h");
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
