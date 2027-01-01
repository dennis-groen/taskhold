import { useLiveUpdates } from "@taskhold/core/lib/live-updates.ts";

import { useHome } from "./home.ts";

export function LiveUpdates() {
  const { reopen } = useHome();
  useLiveUpdates(() => void reopen());
  return null;
}
