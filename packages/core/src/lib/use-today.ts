import { focusManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { today } from "./dates.ts";

const LOOKS_EVERY = Temporal.Duration.from({ seconds: 30 });

export function useToday(): string {
  return useSyncExternalStore(followClock, today);
}

function followClock(onChange: () => void): () => void {
  const timer = setInterval(onChange, LOOKS_EVERY.total("milliseconds"));
  const stopFollowing = focusManager.subscribe(onChange);
  return () => {
    clearInterval(timer);
    stopFollowing();
  };
}
