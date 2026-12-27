import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { memoryPhotoStore } from "@/lib/photo-store.ts";

import {
  followListPhotos,
  holdPhoto,
  keepPhotosOf,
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

  it("keep a photo just taken off its item while Undo could put it back", async () => {
    const queryClient = new QueryClient();
    const store = memoryPhotoStore();
    await store.put("removed", photo("removed"));
    holdPhoto("removed");

    await keepPhotosOf(queryClient, [], store);

    expect(await store.ids()).toEqual(["removed"]);
  });
});
