// Which item photos this device keeps (photo-store.ts), so they show in a shop without signal: the
// photos of lists it has opened, and photos taken here that are still waiting to upload. Everything
// else it had goes, so photos taken off items don't pile up on the phone.
import type { QueryClient } from "@tanstack/react-query";

import { photoStore, type PhotoStore } from "@/lib/photo-store.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { photoQuery, shoppingKeys } from "./shopping.queries.ts";

/** The photos on a list's items */
export function photosOn(list: Pick<ShoppingList, "items">): string[] {
  return list.items.flatMap((item) => (item.photoId ? [item.photoId] : []));
}

/**
 * The kept photos no list on the device has any more, leaving those still waiting to upload (their
 * item may have gone from the list meanwhile, and the upload then fails by itself)
 */
export function photosToDrop(
  kept: readonly string[],
  lists: readonly Pick<ShoppingList, "items">[],
  waiting: readonly string[],
): string[] {
  const needed = new Set([...lists.flatMap(photosOn), ...waiting]);
  return kept.filter((id) => !needed.has(id));
}

/**
 * Fetches the photos of an opened list (`photoIds`) that the device doesn't have yet, and keeps
 * them; then drops the kept photos nothing needs. A failure (no signal) leaves a photo to fetch when it's opened.
 */
export async function keepPhotosOf(
  queryClient: QueryClient,
  photoIds: readonly string[],
  store: PhotoStore = photoStore,
): Promise<void> {
  await Promise.all(
    photoIds.map((photoId) => queryClient.prefetchQuery(photoQuery(photoId, store))),
  );
  const lists = queryClient
    .getQueriesData<ShoppingList>({ queryKey: [...shoppingKeys.all, "list"] })
    .flatMap(([, data]) => (data ? [data] : []));
  const waiting = queryClient
    .getMutationCache()
    .findAll({ mutationKey: shoppingChanges.addPhoto.key, status: "pending" })
    .flatMap((mutation) => photoIdOf(mutation.state.variables));
  await store.remove(photosToDrop(await store.ids(), lists, [...photoIds, ...waiting]));
}

/** The photo a waiting upload carries */
function photoIdOf(vars: unknown): string[] {
  const photoId: unknown =
    typeof vars === "object" && vars !== null && "photoId" in vars ? vars.photoId : null;
  return typeof photoId === "string" ? [photoId] : [];
}
