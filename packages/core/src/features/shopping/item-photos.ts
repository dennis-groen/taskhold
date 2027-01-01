import { noop, onlineManager, type MutationFilters, type QueryClient } from "@tanstack/react-query";

import { KEPT_AFTER_UNLINK_MINUTES } from "@taskhold/api/photo-limits";

import type { PhotoStore } from "../../lib/photo-store.ts";
import { platform } from "../../lib/platform.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { photoQuery, shoppingKeys } from "./shopping.queries.ts";

const HELD_MS = KEPT_AFTER_UNLINK_MINUTES * 60 * 1000;

type Photos = {
  store: PhotoStore;
  held: Map<string, number>;
  seen: Map<string, Set<string>>;
  followed: boolean;
};

const photosByClient = new WeakMap<QueryClient, Photos>();

function photosOf(queryClient: QueryClient, store: PhotoStore = platform().photos): Photos {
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

export function photosOn(list: Pick<ShoppingList, "items">): string[] {
  return list.items.flatMap((item) => (item.photoId ? [item.photoId] : []));
}

export function photosToDrop(
  kept: readonly string[],
  lists: readonly Pick<ShoppingList, "items">[],
  waiting: readonly string[],
): string[] {
  const needed = new Set([...lists.flatMap(photosOn), ...waiting]);
  return kept.filter((id) => !needed.has(id));
}

export async function keepTakenPhoto(
  queryClient: QueryClient,
  photo: Blob,
  store?: PhotoStore,
): Promise<string> {
  const photos = photosOf(queryClient, store);
  const photoId = platform().newId();
  photos.held.set(photoId, now());
  await photos.store.put(photoId, photo);
  queryClient.setQueryData(photoQuery(photoId, photos.store).queryKey, photo);
  return photoId;
}

export const waitingUploads = {
  mutationKey: shoppingChanges.addPhoto.key,
  status: "pending",
} satisfies MutationFilters;

export function uploadedPhotoIds(mutation: { state: { variables: unknown } }): string[] {
  const vars = mutation.state.variables;
  const photoId: unknown =
    typeof vars === "object" && vars !== null && "photoId" in vars ? vars.photoId : null;
  return typeof photoId === "string" ? [photoId] : [];
}

export function waitingPhotoIds(queryClient: QueryClient): string[] {
  return queryClient.getMutationCache().findAll(waitingUploads).flatMap(uploadedPhotoIds);
}

export async function keepPhotosOf(
  queryClient: QueryClient,
  photoIds: readonly string[],
  store?: PhotoStore,
): Promise<void> {
  const photos = photosOf(queryClient, store);
  await Promise.all(
    photoIds.map((photoId) => queryClient.query(photoQuery(photoId, photos.store)).catch(noop)),
  );
  const keep = [...photoIds, ...waitingPhotoIds(queryClient), ...held(photos)];
  await photos.store.remove(photosToDrop(await photos.store.ids(), listsOn(queryClient), keep));
}

function listsOn(queryClient: QueryClient): ShoppingList[] {
  return queryClient
    .getQueriesData<ShoppingList>({ queryKey: [...shoppingKeys.all, "list"] })
    .flatMap(([, data]) => (data ? [data] : []));
}

function photosAt(queryClient: QueryClient, queryHash: string): Set<string> {
  const query = queryClient.getQueryCache().get(queryHash);
  const list = query && queryClient.getQueryData<ShoppingList>(query.queryKey);
  return new Set(list ? photosOn(list) : []);
}

const isList = (queryHash: string) => queryHash.startsWith('["shopping","list",');

export function followListPhotos(queryClient: QueryClient, store?: PhotoStore): void {
  const photos = photosOf(queryClient, store);
  if (photos.followed) return;
  photos.followed = true;
  let queued = false;
  const keep = () => {
    if (queued) return;
    queued = true;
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
      photos.seen.set(queryHash, photosAt(queryClient, queryHash));
    } else if (event.type === "removed") {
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
