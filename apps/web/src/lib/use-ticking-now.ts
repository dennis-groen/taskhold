import { useEffect, useState } from "react";

const EVERY = Temporal.Duration.from({ seconds: 30 });

/**
 * "Now", read again every 30 seconds and when the app comes back to the front, for a time ago that
 * has to move while nobody touches the phone
 */
export function useTickingNow(): Temporal.Instant {
  const [now, setNow] = useState(() => Temporal.Now.instant());
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setNow(Temporal.Now.instant());
    };
    const timer = setInterval(refresh, EVERY.total("milliseconds"));
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}
