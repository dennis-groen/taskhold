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

export function useSettlingItems<T extends { id: string } = { id: string }>({
  steady = false,
}: { steady?: boolean } = {}) {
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
    const pressed = (event: KeyboardEvent) => {
      if (event.key === "Tab") store.stir();
    };
    window.addEventListener("pointerdown", store.stir, { passive: true });
    window.addEventListener("keydown", pressed, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", store.stir);
      window.removeEventListener("keydown", pressed);
      window.removeEventListener("scroll", scrolled);
    };
  }, [steady, store, rows]);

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

// https://bugs.webkit.org/show_bug.cgi?id=171099
function rowFold(
  list: { readonly current: HTMLElement | null },
  steady: boolean,
): {
  fold: Fold;
  settled: () => void;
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
          { height: `${part.offsetHeight}px`, minHeight: "0px", opacity: 1 },
          { opacity: 0, offset: 0.7 },
          { height: "0px", minHeight: "0px", opacity: 0 },
        ],
        { ...LEAVE, fill: "forwards" },
      ),
    );
    return {
      done: Promise.all(leaving.map((animation) => animation.finished)).then(() => {}),
      cancel: () => {
        scrollBack.calledOff();
        dropFolded();
      },
    };
  }
  return { fold, settled, scrolled: () => scrollBack.scrolled(window.scrollY) };
}

export function visibleTop(): number {
  const style = getComputedStyle(document.documentElement);
  const px = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return px("--compact-header-bottom") + px("--aisle-label-h");
}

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
