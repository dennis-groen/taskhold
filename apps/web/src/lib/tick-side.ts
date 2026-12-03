// "Left-handed layout": a setting kept on this device only that puts each row's round button on
// the left. Rows read it through the `ticks-left:` variant (styles/globals.css), which follows
// data-ticks on <html>.
import { useSyncExternalStore } from "react";

import { readStorage, writeStorage } from "./device-storage.ts";

export type TickSide = "right" | "left";

const KEY = "taskhold:ticks";
const listeners = new Set<() => void>();

function read(): TickSide {
  return readStorage(KEY) === "left" ? "left" : "right";
}

/** Puts the setting on <html>; call once at startup, before the first paint */
export function applyTickSide(side: TickSide = read()): void {
  if (side === "left") document.documentElement.dataset.ticks = "left";
  else delete document.documentElement.dataset.ticks;
}

/** The side ticks sit on, and a way to change it on this device */
export function useTickSide(): [TickSide, (side: TickSide) => void] {
  const side = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    read,
    (): TickSide => "right",
  );
  function set(next: TickSide) {
    // When storage is blocked, the choice still applies until the app is closed
    writeStorage(KEY, next);
    applyTickSide(next);
    for (const listener of listeners) listener();
  }
  return [side, set];
}
