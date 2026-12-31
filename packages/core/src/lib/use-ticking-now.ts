import { focusManager } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const EVERY = Temporal.Duration.from({ seconds: 30 });

export function useTickingNow(): Temporal.Instant {
  const [now, setNow] = useState(() => Temporal.Now.instant());
  useEffect(() => {
    const refresh = () => {
      if (focusManager.isFocused()) setNow(Temporal.Now.instant());
    };
    const timer = setInterval(refresh, EVERY.total("milliseconds"));
    const stopFollowing = focusManager.subscribe(refresh);
    return () => {
      clearInterval(timer);
      stopFollowing();
    };
  }, []);
  return now;
}
