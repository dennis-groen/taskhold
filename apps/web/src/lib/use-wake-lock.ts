import { useEffect, useState } from "react";

import { browserWakeLock, keepScreenOn } from "./screen-wake-lock.ts";

export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => (active ? keepScreenOn(browserWakeLock, setHeld) : undefined), [active]);

  return held;
}
