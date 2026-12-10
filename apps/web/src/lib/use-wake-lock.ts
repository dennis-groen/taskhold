import { useEffect, useState } from "react";

/**
 * Keeps the screen on while `active`, so a phone in a shopping trolley doesn't lock between aisles.
 * The browser lets the lock go whenever the page is hidden, so it's asked for again each time the
 * page comes back. Returns whether the screen is being kept on now: false where the browser has no
 * Screen Wake Lock, refuses it (battery saver), or while the page is hidden.
 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    // A request still on its way, so coming back to the page meanwhile doesn't ask for a second
    // lock that cleanup would never release
    let requesting = false;
    let stopped = false;

    async function acquire() {
      if (document.visibilityState !== "visible" || requesting) return;
      if (sentinel && !sentinel.released) return;
      requesting = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) {
          void next.release();
          return;
        }
        sentinel = next;
        setHeld(true);
        // Only the current lock's release counts: one from an earlier run, let go late, mustn't
        // hide the newer one
        next.addEventListener("release", () => !stopped && sentinel === next && setHeld(false), {
          once: true,
        });
      } catch {
        // Refused (battery saver, or the page lost focus on the way): the screen just locks as usual
        setHeld(false);
      } finally {
        requesting = false;
      }
    }

    const onVisibility = () => void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    void acquire();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release();
      setHeld(false);
    };
  }, [active]);

  return held;
}
