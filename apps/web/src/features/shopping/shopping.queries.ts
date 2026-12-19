import { queryOptions } from "@tanstack/react-query";

import { errorCode } from "@/lib/api.ts";
import { isLive } from "@/lib/live-updates.ts";

import { photoStore, type PhotoStore } from "@/lib/photo-store.ts";

import { fetchAisles, fetchHistory, fetchList, fetchLists, fetchPhoto } from "./shopping.api.ts";

// Everything under ["shopping"] is refetched after a change, so counts on the dashboard stay right
export const shoppingKeys = {
  all: ["shopping"] as const,
  lists: () => [...shoppingKeys.all, "lists"] as const,
  list: (listId: string) => [...shoppingKeys.all, "list", listId] as const,
  history: () => [...shoppingKeys.all, "history"] as const,
  aisles: () => [...shoppingKeys.all, "aisles"] as const,
  // A blob, which the offline copy (JSON) leaves out: photo-store.ts keeps it instead
  photo: (photoId: string) => [...shoppingKeys.all, "photo", photoId] as const,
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

/**
 * An item's photo: from this device when it's kept here (photo-store.ts), else from the API, and
 * then kept. A photo id always means the same photo, so it never goes stale.
 */
export const photoQuery = (photoId: string, store: PhotoStore = photoStore) =>
  queryOptions({
    queryKey: shoppingKeys.photo(photoId),
    queryFn: async () => {
      const kept = await store.get(photoId);
      if (kept) return kept;
      const photo = await fetchPhoto(photoId);
      await store.put(photoId, photo);
      return photo;
    },
    staleTime: Infinity,
    // A photo id always means the same photo: a refetch of the area keeps the blob it had, so its
    // object URL (and the <img> showing it) stays as it is
    structuralSharing: (old: unknown, next: unknown) => old ?? next,
    retry: (failureCount, error) => errorCode(error) !== "PHOTO_NOT_FOUND" && failureCount < 2,
  });
