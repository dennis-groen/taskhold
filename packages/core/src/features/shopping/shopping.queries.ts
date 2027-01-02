import { queryOptions } from "@tanstack/react-query";

import { errorCode } from "../../lib/api.ts";
import { isLive } from "../../lib/live-updates.ts";

import type { PhotoStore } from "../../lib/photo-store.ts";
import { platform } from "../../lib/platform.ts";

import { fetchAisles, fetchHistory, fetchList, fetchLists, fetchPhoto } from "./shopping.api.ts";

export const shoppingKeys = {
  all: ["shopping"] as const,
  lists: () => [...shoppingKeys.all, "lists"] as const,
  openLists: () => [...shoppingKeys.all, "list"] as const,
  list: (listId: string) => [...shoppingKeys.all, "list", listId] as const,
  history: () => [...shoppingKeys.all, "history"] as const,
  aisles: () => [...shoppingKeys.all, "aisles"] as const,
  photo: (photoId: string) => [...shoppingKeys.all, "photo", photoId] as const,
};

export const aislesQuery = () =>
  queryOptions({
    queryKey: shoppingKeys.aisles(),
    queryFn: fetchAisles,
  });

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

const LIST_POLL_INTERVAL = 5_000;

export const listQuery = (listId: string) =>
  queryOptions({
    queryKey: shoppingKeys.list(listId),
    queryFn: () => fetchList(listId),
    refetchInterval: (query) =>
      isLive() || isListGone(query.state.error) ? false : LIST_POLL_INTERVAL,
    retry: (failureCount, error) => !isListGone(error) && failureCount < 3,
  });

export function isListGone(error: unknown): boolean {
  return errorCode(error) === "LIST_NOT_FOUND";
}

export const photoQuery = (photoId: string, store: PhotoStore = platform().photos) =>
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
    structuralSharing: (old: unknown, next: unknown) => old ?? next,
    retry: (failureCount, error) => errorCode(error) !== "PHOTO_NOT_FOUND" && failureCount < 2,
  });
