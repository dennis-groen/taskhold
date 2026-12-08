// Loads lists' items before they're opened, so opening a list doesn't wait for the API: a whole
// round trip when the server is far away.
import type { QueryClient } from "@tanstack/react-query";

import { listQuery, listsQuery } from "./shopping.queries.ts";

/**
 * How many lists are loaded ahead, from the top of the overview. A household can have 50; the
 * ones below are opened rarely enough to load when they are.
 */
const LOAD_AHEAD = 10;

/**
 * Loads the items of the first lists that the device doesn't have yet, in the background. Lists
 * already loaded refresh when they're opened. Call once the overview's lists are in the cache.
 */
export function fetchListsAhead(queryClient: QueryClient): void {
  const lists = queryClient.getQueryData(listsQuery().queryKey) ?? [];
  for (const { id } of lists.slice(0, LOAD_AHEAD)) {
    if (queryClient.getQueryState(listQuery(id).queryKey)) continue;
    // A failure leaves the list to load, and to say so, when it's opened
    void queryClient.prefetchQuery(listQuery(id));
  }
}
