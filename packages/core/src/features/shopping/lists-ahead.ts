import { noop, type QueryClient } from "@tanstack/react-query";

import { listQuery, listsQuery } from "./shopping.queries.ts";

export const LOAD_AHEAD = 10;

const STARTED = Temporal.Now.instant().epochMilliseconds;

export function fetchListsAhead(queryClient: QueryClient, startedAt = STARTED): void {
  const lists = queryClient.getQueryData(listsQuery().queryKey) ?? [];
  for (const { id } of lists.slice(0, LOAD_AHEAD)) {
    const state = queryClient.getQueryState(listQuery(id).queryKey);
    if (state && state.dataUpdatedAt >= startedAt) continue;
    void queryClient.query(listQuery(id)).catch(noop);
  }
}
