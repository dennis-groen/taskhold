// Which item photos this device keeps (photo-store.ts), so they show in a shop without signal: the
// photos of every list it keeps (the offline copy, the lists loaded ahead), fetched as soon as a list
// arrives or changes and whenever the connection comes back, so a housemate's photo is there before
// the list is first opened in the shop; and photos taken here that are still waiting to upload.
// Everything else it had goes, so photos taken off items don't pile up on the phone.
import { onlineManager, type QueryClient } from "@tanstack/react-query";

import { photoStore, type PhotoStore } from "@/lib/photo-store.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { photoQuery, shoppingKeys } from "./shopping.queries.ts";

// How long a photo taken off an item stays on the phone, as the API keeps it, for the sheet's Undo
const HELD_FOR_UNDO_MS = 10 * 60 * 1000;
/** Photos just taken off items (Remove photo, Retake), by when */
const heldForUndo = new Map<string, number>();

/**
 * Keeps a photo just taken off its item on the phone while Undo could put it back, so an Undo made
 * offline doesn't bring back a photo the phone has dropped
 */
export function holdForUndo(photoId: string, now = Temporal.Now.instant().epochMilliseconds): void {
  heldForUndo.set(photoId, now);
}

function held(now: number): string[] {
  for (const [photoId, at] of heldForUndo) {
    if (now - at > HELD_FOR_UNDO_MS) heldForUndo.delete(photoId);
  }
  return [...heldForUndo.keys()];
}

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
  const lists = listsOn(queryClient);
  const waiting = queryClient
    .getMutationCache()
    .findAll({ mutationKey: shoppingChanges.addPhoto.key, status: "pending" })
    .flatMap((mutation) => photoIdOf(mutation.state.variables));
  const keep = [...photoIds, ...waiting, ...held(Temporal.Now.instant().epochMilliseconds)];
  await store.remove(photosToDrop(await store.ids(), lists, keep));
}

/** The photo a waiting upload carries */
function photoIdOf(vars: unknown): string[] {
  const photoId: unknown =
    typeof vars === "object" && vars !== null && "photoId" in vars ? vars.photoId : null;
  return typeof photoId === "string" ? [photoId] : [];
}

/** Every list the device has */
function listsOn(queryClient: QueryClient): ShoppingList[] {
  return queryClient
    .getQueriesData<ShoppingList>({ queryKey: [...shoppingKeys.all, "list"] })
    .flatMap(([, data]) => (data ? [data] : []));
}

const followed = new WeakSet<QueryClient>();

/**
 * Keeps the photos of every list on the device from now on: at once, after each list loads or
 * changes (a housemate's photo arrives through live updates), and when the connection is back.
 * Once per query client; returns nothing to stop, as it lasts as long as the app.
 */
export function followListPhotos(queryClient: QueryClient, store: PhotoStore = photoStore): void {
  if (followed.has(queryClient)) return;
  followed.add(queryClient);
  let queued = false;
  const keep = () => {
    if (queued) return;
    queued = true;
    // One pass for a burst of list refetches
    setTimeout(() => {
      queued = false;
      void keepPhotosOf(queryClient, listsOn(queryClient).flatMap(photosOn), store);
    }, 0);
  };
  keep();
  queryClient.getQueryCache().subscribe((event) => {
    // The hash is the key as JSON: ["shopping","list",<id>]
    if (!event.query.queryHash.startsWith('["shopping","list",')) return;
    if (event.type === "updated" && event.action.type === "success") keep();
  });
  onlineManager.subscribe((online) => {
    if (online) keep();
  });
}
