import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryPhotoStore } from "@/lib/photo-store.ts";

import { KEPT_AFTER_UNLINK_MINUTES } from "@taskhold/api/photo-limits";

import {
  followListPhotos,
  keepPhotosOf,
  keepTakenPhoto,
  photosOn,
  photosToDrop,
} from "./item-photos.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { listQuery, photoQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({ fetchPhoto: vi.fn<(photoId: string) => Promise<Blob>>() }));
vi.mock("./shopping.api.ts", () => api);

const item = (id: string, photoId: string | null): ShoppingItem => ({
  id,
  name: id,
  quantity: null,
  checked: false,
  addedBy: null,
  checkedBy: null,
  checkedAt: null,
  createdAt: "2026-12-01T10:00:00Z",
  photoId,
});

const listWith = (id: string, ...items: ShoppingItem[]): ShoppingList => ({
  id,
  name: id,
  items,
  trip: null,
  aisleOrder: null,
  sortByAisle: null,
});

const photo = (text: string) => new Blob([text], { type: "image/webp" });

beforeEach(() => {
  vi.resetAllMocks();
  api.fetchPhoto.mockImplementation(async (photoId) => photo(photoId));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("photos kept on the device", () => {
  it("drop what no list has any more, but keep one still waiting to upload", () => {
    const lists = [
      listWith("a", item("cover", "p1"), item("milk", null)),
      listWith("b", item("lamp", "p2")),
    ];
    expect(photosToDrop(["p1", "p2", "p3", "p4"], lists, ["p4"])).toEqual(["p3"]);
  });

  it("are fetched for an opened list and kept, and the ones nothing needs go", async () => {
    const queryClient = new QueryClient();
    const store = memoryPhotoStore();
    await store.put("old", photo("old"));
    await store.put("p1", photo("p1"));
    const groceries = listWith("groceries", item("cover", "p1"), item("lamp", "p2"));
    queryClient.setQueryData(listQuery("groceries").queryKey, groceries);

    await keepPhotosOf(queryClient, photosOn(groceries), store);

    expect((await store.ids()).toSorted()).toEqual(["p1", "p2"]);
    // p1 was on the device, so only p2 came from the API
    expect(api.fetchPhoto).toHaveBeenCalledExactlyOnceWith("p2");
    expect(queryClient.getQueryData(photoQuery("p2").queryKey)).toBeInstanceOf(Blob);
  });

  it("keep what they have when the API can't be reached", async () => {
    api.fetchPhoto.mockRejectedValue(new TypeError("Failed to fetch"));
    const queryClient = new QueryClient({
      // The query still tries again, without waiting seconds in between
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    const store = memoryPhotoStore();
    await store.put("p1", photo("p1"));
    const groceries = listWith("groceries", item("cover", "p1"), item("lamp", "p2"));

    await keepPhotosOf(queryClient, photosOn(groceries), store);

    expect(await store.ids()).toEqual(["p1"]);
  });

  it("are fetched for every list on the device, and for a list as a housemate's photo arrives", async () => {
    const queryClient = new QueryClient();
    const store = memoryPhotoStore();
    // A list loaded ahead, never opened
    queryClient.setQueryData(
      listQuery("hardware").queryKey,
      listWith("hardware", item("cover", "p1")),
    );

    followListPhotos(queryClient, store);
    await vi.waitFor(() => expect(api.fetchPhoto).toHaveBeenCalledWith("p1"), { interval: 1 });

    // A refetch after a live update brings a housemate's new photo
    queryClient.setQueryData(
      listQuery("hardware").queryKey,
      listWith("hardware", item("cover", "p1"), item("lamp", "p2")),
    );
    await vi.waitFor(async () => expect((await store.ids()).toSorted()).toEqual(["p1", "p2"]), {
      interval: 1,
    });
  });
});

/** A client following its lists' photos, with `lists` on it and their photos kept */
async function following(...lists: ShoppingList[]) {
  const queryClient = new QueryClient();
  const store = memoryPhotoStore();
  for (const list of lists) {
    queryClient.setQueryData(listQuery(list.id).queryKey, list);
    for (const photoId of photosOn(list)) {
      await store.put(photoId, photo(photoId));
      queryClient.setQueryData(photoQuery(photoId).queryKey, photo(photoId));
    }
  }
  followListPhotos(queryClient, store);
  await keepPhotosOf(queryClient, []);
  return { queryClient, store };
}

describe("a photo that leaves a list on the device", () => {
  it("is kept through the next pass, so an Undo made offline brings back a photo the phone has", async () => {
    const { queryClient, store } = await following(
      listWith("groceries", item("cover", "p1"), item("milk", null)),
    );

    // The item removed (a change shown here, or a housemate's removal refetched)
    queryClient.setQueryData(
      listQuery("groceries").queryKey,
      listWith("groceries", item("milk", null)),
    );
    await keepPhotosOf(queryClient, []);

    expect(await store.ids()).toEqual(["p1"]);
  });

  it("goes once the API no longer keeps it for Undo", async () => {
    const { queryClient, store } = await following(listWith("groceries", item("cover", "p1")));
    queryClient.setQueryData(listQuery("groceries").queryKey, listWith("groceries"));

    const later = Temporal.Now.instant().add({ minutes: KEPT_AFTER_UNLINK_MINUTES + 1 });
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(later);
    await keepPhotosOf(queryClient, []);

    expect(await store.ids()).toEqual([]);
  });

  it("is kept when a retake replaces it", async () => {
    const { queryClient, store } = await following(listWith("groceries", item("cover", "old")));

    queryClient.setQueryData(
      listQuery("groceries").queryKey,
      listWith("groceries", item("cover", "new")),
    );
    await keepPhotosOf(queryClient, ["new"]);

    expect((await store.ids()).toSorted()).toEqual(["new", "old"]);
  });

  it("is held from what a list brought back from the offline copy had, and that holds nothing", async () => {
    const { queryClient, store } = await following();
    await store.put("p1", photo("p1"));
    await store.put("gone", photo("gone"));

    // What hydrating the offline copy does: the query arrives with its list
    queryClient.getQueryCache().build(queryClient, {
      queryKey: listQuery("groceries").queryKey,
      initialData: listWith("groceries", item("cover", "p1")),
    });
    await keepPhotosOf(queryClient, []);
    expect(await store.ids()).toEqual(["p1"]);

    // The refetch says the item went meanwhile
    queryClient.setQueryData(listQuery("groceries").queryKey, listWith("groceries"));
    await keepPhotosOf(queryClient, []);
    expect(await store.ids()).toEqual(["p1"]);
  });
});

describe("a photo just taken", () => {
  it("is kept and shown at once, and a pass before its item has it doesn't drop it", async () => {
    const queryClient = new QueryClient();
    const store = memoryPhotoStore();
    followListPhotos(queryClient, store);
    queryClient.setQueryData(listQuery("groceries").queryKey, listWith("groceries"));

    const photoId = await keepTakenPhoto(queryClient, photo("taken"));
    await keepPhotosOf(queryClient, []);

    expect(await store.ids()).toEqual([photoId]);
    expect(queryClient.getQueryData(photoQuery(photoId).queryKey)).toEqual(photo("taken"));
  });
});
