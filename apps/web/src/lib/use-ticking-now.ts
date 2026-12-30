import { useEffect, useState } from "react";

const EVERY = Temporal.Duration.from({ seconds: 30 });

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
