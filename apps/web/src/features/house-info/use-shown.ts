import { useEffect, useState } from "react";

/**
 * Whether something hidden is showing. Shown means while you look: putting the phone away hides it
 * again.
 */
export function useShown(): [shown: boolean, setShown: (shown: boolean) => void] {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return undefined;
    const hide = () => {
      if (document.visibilityState === "hidden") setShown(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [shown]);
  return [shown, setShown];
}
