// Which item photos this device keeps (photo-store.ts), so they show in a shop without signal: the
// photos of every list it keeps (the offline copy, the lists loaded ahead), fetched as soon as a list
// arrives or changes and whenever the connection comes back, so a housemate's photo is there before
// the list is first opened in the shop; photos taken here that are still waiting to upload; and,
// for a while, photos that just left a list, so an Undo made offline brings back one the phone still
// has. Everything else it had goes, so photos taken off items don't pile up on the phone.
//
// Each query client has its own: the store it keeps photos in, given once, and what it holds.
import { onlineManager, type MutationFilters, type QueryClient } from "@tanstack/react-query";

import { KEPT_AFTER_UNLINK_MINUTES } from "@taskhold/api/photo-limits";

import { photoStore, type PhotoStore } from "@/lib/photo-store.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { photoQuery, shoppingKeys } from "./shopping.queries.ts";

// How long a held photo stays on the phone whatever the lists say: as long as the API keeps one
// taken off its item, for Undo
const HELD_MS = KEPT_AFTER_UNLINK_MINUTES * 60 * 1000;

type Photos = {
  store: PhotoStore;
  /** Photos kept whatever the lists say, by when they were held */
  held: Map<string, number>;
  /** The photos each list query had when last seen, by query hash */
  seen: Map<string, Set<string>>;
  followed: boolean;
};

const photosByClient = new WeakMap<QueryClient, Photos>();

/** The client's photos, made on first use with `store` */
function photosOf(queryClient: QueryClient, store: PhotoStore = photoStore): Photos {
  let photos = photosByClient.get(queryClient);
  if (!photos) {
    photos = { store, held: new Map(), seen: new Map(), followed: false };
    photosByClient.set(queryClient, photos);
  }
  return photos;
}

const now = () => Temporal.Now.instant().epochMilliseconds;

function held(photos: Photos): string[] {
  const at = now();
  for (const [photoId, since] of photos.held) {
    if (at - since > HELD_MS) photos.held.delete(photoId);
  }
  return [...photos.held.keys()];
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
 * Keeps a photo just taken on this device: held, since no list has it until its change runs, put in
 * the store its upload reads it from (after a restart too), and shown at once. Returns its new id.
 */
export async function keepTakenPhoto(
  queryClient: QueryClient,
  photo: Blob,
  store?: PhotoStore,
): Promise<string> {
  const photos = photosOf(queryClient, store);
  const photoId = crypto.randomUUID();
  photos.held.set(photoId, now());
  await photos.store.put(photoId, photo);
  queryClient.setQueryData(photoQuery(photoId, photos.store).queryKey, photo);
  return photoId;
}

/** Uploads of photos taken on this device, still waiting */
export const waitingUploads = {
  mutationKey: shoppingChanges.addPhoto.key,
  status: "pending",
} satisfies MutationFilters;

/** The photo a waiting upload carries */
export function uploadedPhotoIds(mutation: { state: { variables: unknown } }): string[] {
  const vars = mutation.state.variables;
  const photoId: unknown =
    typeof vars === "object" && vars !== null && "photoId" in vars ? vars.photoId : null;
  return typeof photoId === "string" ? [photoId] : [];
}

/** Photos taken on this device and still waiting to upload */
export function waitingPhotoIds(queryClient: QueryClient): string[] {
  return queryClient.getMutationCache().findAll(waitingUploads).flatMap(uploadedPhotoIds);
}

/**
 * Fetches the photos of an opened list (`photoIds`) that the device doesn't have yet, and keeps
 * them; then drops the kept photos nothing needs. A failure (no signal) leaves a photo to fetch when it's opened.
 */
export async function keepPhotosOf(
  queryClient: QueryClient,
  photoIds: readonly string[],
  store?: PhotoStore,
): Promise<void> {
  const photos = photosOf(queryClient, store);
  await Promise.all(
    photoIds.map((photoId) => queryClient.prefetchQuery(photoQuery(photoId, photos.store))),
  );
  const keep = [...photoIds, ...waitingPhotoIds(queryClient), ...held(photos)];
  await photos.store.remove(photosToDrop(await photos.store.ids(), listsOn(queryClient), keep));
}

/** Every list the device has */
function listsOn(queryClient: QueryClient): ShoppingList[] {
  return queryClient
    .getQueriesData<ShoppingList>({ queryKey: [...shoppingKeys.all, "list"] })
    .flatMap(([, data]) => (data ? [data] : []));
}

/** The photos on a list query's list, which may not have arrived */
function photosAt(queryClient: QueryClient, queryHash: string): Set<string> {
  const query = queryClient.getQueryCache().get(queryHash);
  const list = query && queryClient.getQueryData<ShoppingList>(query.queryKey);
  return new Set(list ? photosOn(list) : []);
}

/** The hash is the key as JSON: ["shopping","list",<id>] */
const isList = (queryHash: string) => queryHash.startsWith('["shopping","list",');

/**
 * Keeps the photos of every list on the device from now on: at once, after each list loads or
 * changes (a housemate's photo arrives through live updates), and when the connection is back.
 * A photo that leaves a list on the device (a change shown here, a rollback, a refetch) is held
 * while the API keeps it, so whichever command took it off, its Undo finds it offline.
 * Once per query client; returns nothing to stop, as it lasts as long as the app.
 */
export function followListPhotos(queryClient: QueryClient, store?: PhotoStore): void {
  const photos = photosOf(queryClient, store);
  if (photos.followed) return;
  photos.followed = true;
  let queued = false;
  const keep = () => {
    if (queued) return;
    queued = true;
    // One pass for a burst of list refetches
    setTimeout(() => {
      queued = false;
      void keepPhotosOf(queryClient, listsOn(queryClient).flatMap(photosOn));
    }, 0);
  };
  const cache = queryClient.getQueryCache();
  for (const query of cache.getAll()) {
    if (isList(query.queryHash))
      photos.seen.set(query.queryHash, photosAt(queryClient, query.queryHash));
  }
  keep();
  cache.subscribe((event) => {
    const queryHash: string = event.query.queryHash;
    if (!isList(queryHash)) return;
    if (event.type === "added") {
      // Brought back from the offline copy, or about to load: what it has is where it starts
      photos.seen.set(queryHash, photosAt(queryClient, queryHash));
    } else if (event.type === "removed") {
      // A deleted list: its photos simply go with the next pass
      photos.seen.delete(queryHash);
    } else if (event.type === "updated" && event.action.type === "success") {
      const next = photosAt(queryClient, queryHash);
      const at = now();
      for (const photoId of photos.seen.get(queryHash) ?? []) {
        if (!next.has(photoId)) photos.held.set(photoId, at);
      }
      photos.seen.set(queryHash, next);
      keep();
    }
  });
  onlineManager.subscribe((online) => {
    if (online) keep();
  });
}
