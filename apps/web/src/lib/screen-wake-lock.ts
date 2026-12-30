export interface WakeLockDevice {
  supported(): boolean;
  visible(): boolean;
  onVisibilityChange(listener: () => void): () => void;
  request(): Promise<ScreenLock>;
}

export interface ScreenLock {
  readonly released: boolean;
  release(): Promise<void>;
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

export function keepScreenOn(device: WakeLockDevice, onHeld: (held: boolean) => void): () => void {
  if (!device.supported()) return () => {};
  let current: ScreenLock | null = null;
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
      next.onRelease(() => !stopped && current === next && onHeld(false));
    } catch {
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
