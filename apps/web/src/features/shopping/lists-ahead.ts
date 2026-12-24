// Loads lists' items before they're opened, so opening a list doesn't wait for the API: a whole
// round trip when the server is far away.
import type { QueryClient } from "@tanstack/react-query";

import { listQuery, listsQuery } from "./shopping.queries.ts";

/**
 * How many lists are loaded ahead, from the top of the overview. A household can have 50; the
 * ones below are opened rarely enough to load when they are.
 */
export const LOAD_AHEAD = 10;

/** When this run of the app started: lists the offline copy brought back are from before it */
const STARTED = Temporal.Now.instant().epochMilliseconds;

/**
 * Loads the items of the first lists in the background: the ones the device doesn't have yet, and
 * once per run the ones the offline copy brought back from an earlier run, so what housemates
 * changed meanwhile (a photo, say: item-photos.ts keeps it) is on the phone before the shop. Lists
 * loaded in this run refresh when they're opened. Call once the overview's lists are in the cache.
 */
export function fetchListsAhead(queryClient: QueryClient, startedAt = STARTED): void {
  const lists = queryClient.getQueryData(listsQuery().queryKey) ?? [];
  for (const { id } of lists.slice(0, LOAD_AHEAD)) {
    const state = queryClient.getQueryState(listQuery(id).queryKey);
    if (state && state.dataUpdatedAt >= startedAt) continue;
    // A failure leaves the list to load, and to say so, when it's opened
    void queryClient.prefetchQuery(listQuery(id));
  }
}
