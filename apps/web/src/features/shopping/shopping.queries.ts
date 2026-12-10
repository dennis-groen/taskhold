import { queryOptions } from "@tanstack/react-query";

import { errorCode } from "@/lib/api.ts";
import { isLive } from "@/lib/live-updates.ts";

import { fetchAisles, fetchHistory, fetchList, fetchLists } from "./shopping.api.ts";

// Everything under ["shopping"] is refetched after a change, so counts on the dashboard stay right
export const shoppingKeys = {
  all: ["shopping"] as const,
  lists: () => [...shoppingKeys.all, "lists"] as const,
  list: (listId: string) => [...shoppingKeys.all, "list", listId] as const,
  history: () => [...shoppingKeys.all, "history"] as const,
  aisles: () => [...shoppingKeys.all, "aisles"] as const,
};

/**
 * Items the household moved to another aisle. Under "shopping", so it's saved for offline use and
 * refetched when anyone moves one.
 */
export const aislesQuery = () =>
  queryOptions({
    queryKey: shoppingKeys.aisles(),
    queryFn: fetchAisles,
  });

/**
 * What the household has bought, for "buy again". Under "shopping", so it's saved for offline use
 * and refetched when anyone ticks something off.
 */
export const historyQuery = () =>
  queryOptions({
    queryKey: shoppingKeys.history(),
    queryFn: fetchHistory,
  });

export const listsQuery = () =>
  queryOptions({
    queryKey: shoppingKeys.lists(),
    queryFn: fetchLists,
  });

/** How often an open list checks for changes from other members while live updates are down */
const LIST_POLL_INTERVAL = 5_000;

export const listQuery = (listId: string) =>
  queryOptions({
    queryKey: shoppingKeys.list(listId),
    queryFn: () => fetchList(listId),
    // Changes from others normally arrive through live updates. Without them it polls, pausing while
    // the tab is hidden. Stops once someone deletes the list, since every poll would fail the same way.
    refetchInterval: (query) =>
      isLive() || isListGone(query.state.error) ? false : LIST_POLL_INTERVAL,
    retry: (failureCount, error) => !isListGone(error) && failureCount < 3,
  });

/** True when the list was deleted, or never belonged to this household */
export function isListGone(error: unknown): boolean {
  return errorCode(error) === "LIST_NOT_FOUND";
}
