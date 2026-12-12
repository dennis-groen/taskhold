// Keeping the screen on (Screen Wake Lock), so a phone in a shopping trolley doesn't lock between
// aisles. Every decision about when to ask lives here, tested with a fake device.

/** What keeping the screen on needs from the browser. The browser implements it below; tests use a fake. */
export interface WakeLockDevice {
  supported(): boolean;
  visible(): boolean;
  /** Calls `listener` whenever the page is shown or hidden; returns a function that stops listening */
  onVisibilityChange(listener: () => void): () => void;
  /** Asks for a screen lock; rejects when refused */
  request(): Promise<ScreenLock>;
}

export interface ScreenLock {
  readonly released: boolean;
  release(): Promise<void>;
  /** Calls `listener` once, when the browser or release() lets the lock go */
  onRelease(listener: () => void): void;
}

export const browserWakeLock: WakeLockDevice = {
  supported: () => "wakeLock" in navigator,
  visible: () => document.visibilityState === "visible",
  onVisibilityChange(listener) {
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
  async request() {
    const sentinel = await navigator.wakeLock.request("screen");
    return {
      get released() {
        return sentinel.released;
      },
      release: () => sentinel.release(),
      onRelease(listener) {
        sentinel.addEventListener("release", listener, { once: true });
      },
    };
  },
};

/**
 * Keeps the screen on through `device` until the returned stop() is called: asks while the page
 * is visible, asks again each time it comes back, and reports through `onHeld` whether a lock
 * holds now. Never asks twice at once, lets go of a lock that arrives after stop(), and ignores
 * the release of any lock but the current one.
 */
export function keepScreenOn(device: WakeLockDevice, onHeld: (held: boolean) => void): () => void {
  if (!device.supported()) return () => {};
  let current: ScreenLock | null = null;
  // A request still on its way, so coming back to the page meanwhile doesn't ask for a second
  // lock that stop() would never release
  let requesting = false;
  let stopped = false;

  async function acquire() {
    if (stopped || requesting || !device.visible()) return;
    if (current && !current.released) return;
    requesting = true;
    try {
      const next = await device.request();
      if (stopped) {
        void next.release();
        return;
      }
      current = next;
      onHeld(true);
      // Only the current lock's release counts: one from an earlier request, let go late, mustn't
      // hide the newer one
      next.onRelease(() => !stopped && current === next && onHeld(false));
    } catch {
      // Refused (battery saver, or the page lost focus on the way): the screen just locks as usual
      if (!stopped) onHeld(false);
    } finally {
      requesting = false;
    }
  }

  const unsubscribe = device.onVisibilityChange(() => void acquire());
  void acquire();
  return () => {
    stopped = true;
    unsubscribe();
    void current?.release();
    onHeld(false);
  };
}
