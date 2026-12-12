import { useEffect, useState } from "react";

import { browserWakeLock, keepScreenOn } from "./screen-wake-lock.ts";

/**
 * Keeps the screen on while `active` (`keepScreenOn` in `screen-wake-lock.ts` decides when to ask).
 * Returns whether the screen is being kept on now: false where the browser has no Screen Wake Lock,
 * refuses it (battery saver), or while the page is hidden.
 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);

  // stop() reports false, so `held` goes back to false whenever `active` does
  useEffect(() => (active ? keepScreenOn(browserWakeLock, setHeld) : undefined), [active]);

  return held;
}
