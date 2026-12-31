import { useSyncExternalStore } from "react";

import { readStorage, writeStorage } from "@taskhold/core/lib/device-storage.ts";

export type TickSide = "right" | "left";

const KEY = "taskhold:ticks";
const listeners = new Set<() => void>();

function read(): TickSide {
  return readStorage(KEY) === "left" ? "left" : "right";
}

export function applyTickSide(side: TickSide = read()): void {
  if (side === "left") document.documentElement.dataset.ticks = "left";
  else delete document.documentElement.dataset.ticks;
}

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
    writeStorage(KEY, next);
    applyTickSide(next);
    for (const listener of listeners) listener();
  }
  return [side, set];
}
