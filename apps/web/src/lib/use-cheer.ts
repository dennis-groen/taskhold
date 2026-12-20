import { useState } from "react";

import { clearsTheLast } from "./cheer.ts";

/** The slab's cheer count, and what to call on a tick: it goes up when the tick clears the last */
export function useCheer<T>(items: readonly T[], due: (item: T) => boolean) {
  const [cheer, setCheer] = useState(0);
  const ticked = (item: T) => {
    if (clearsTheLast(items, item, due)) setCheer((count) => count + 1);
  };
  return { cheer, ticked };
}
