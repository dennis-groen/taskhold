import { useState } from "react";

import { clearsTheLast } from "./cheer.ts";

export function useCheer<T>(items: readonly T[], due: (item: T) => boolean) {
  const [cheer, setCheer] = useState(0);
  const ticked = (item: T) => {
    if (clearsTheLast(items, item, due)) setCheer((count) => count + 1);
  };
  return { cheer, ticked };
}
