import { useBuyAgainHistoryCount } from "@taskhold/core/features/shopping/shopping.hooks.ts";

import { useMediaQuery } from "@/lib/use-media-query.ts";

export function useBuyAgainBeside(): boolean {
  const wide = useMediaQuery("(width >= 80rem)");
  return useBuyAgainHistoryCount() > 0 && wide;
}
