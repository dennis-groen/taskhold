// What each thing a person does to a shopping list, or to the lists, sends and says. What the
// changes do to the list is shopping.changes.test.ts's.
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { notify, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";
import { photoStore } from "@/lib/photo-store.ts";

import type { ShoppingItem, ShoppingList, ShoppingTrip } from "./shopping.api.ts";
import { followListPhotos, keepPhotosOf } from "./item-photos.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listCommands, manageListCommands } from "./shopping-commands.ts";
import { CATEGORIES, type Category } from "./categories.ts";
import { aislesQuery, listQuery, listsQuery, photoQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  createList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  renameList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearCheckedItems: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  setAisle: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  setAisleOrder: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  setSortByAisle: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  uploadItemPhoto: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  addItem: vi.fn(),
  forgetHistory: vi.fn(),
  fetchHistory: vi.fn(),
  fetchAisles: vi.fn(),
  fetchList: vi.fn(),
  fetchLists: vi.fn(),
}));
vi.mock("@/lib/feedback.ts", () => ({
  changeFailed: vi.fn(),
  offerUndo: vi.fn(),
  notify: vi.fn(),
}));

const me = { id: "me", name: "Me" };
const item: ShoppingItem = {
  id: "milk",
  name: "Milk",
  quantity: "2",
  checked: true,
  addedBy: me,
  checkedBy: me,
  checkedAt: "2026-11-01T12:30:00Z",
  createdAt: "2026-11-01T12:00:00Z",
  photoId: null,
};
const milk = item;
const eggs = { ...item, id: "eggs", name: "Eggs" };
const bread = {
  ...item,
  id: "bread",
  name: "Bread",
  checked: false,
  checkedBy: null,
  checkedAt: null,
};

function appClient(items = [milk, eggs, bread], trip: ShoppingTrip | null = null) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items,
    trip,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: items.length, openCount: 1 },
  ]);
  return queryClient;
}

function shown(queryClient: QueryClient, id: string) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.items.find((i) => i.id === id);
}

type Person = { id: string; name: string };

function tripBy(shopper: Person, ...others: Person[]): ShoppingTrip {
  const startedAt = "2026-11-01T12:00:00Z";
  const shoppers = [shopper, ...others].map((person) => ({ ...person, joinedAt: startedAt }));
  return { id: `trip-${shopper.id}`, shopper, startedAt, shoppers };
}

function shownTrip(queryClient: QueryClient) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.trip;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("an item on the list", () => {
  it("is ticked by the viewer, remembering only their name and id", async () => {
    const queryClient = appClient();
    const viewer = { ...me, image: "https://example.com/me.png" };
    listCommands(queryClient, "list", viewer).toggle("bread", true);

    expect(shown(queryClient, "bread")?.checkedBy).toEqual(me);
    await vi.waitFor(
      () =>
        expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "bread", { checked: true }),
      { interval: 1 },
    );
  });

  it("sends only the fields an edit changed", async () => {
    listCommands(appClient(), "list", me).edit(milk, { name: "Oat milk", quantity: "2" });

    await vi.waitFor(
      () =>
        expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "milk", {
          name: "Oat milk",
        }),
      { interval: 1 },
    );
  });

  it("sends nothing for an edit that changed nothing", async () => {
    listCommands(appClient(), "list", me).edit(milk, { name: "Milk", quantity: "2" });
    await settled();

    expect(api.updateItem).not.toHaveBeenCalled();
  });

  it("says which item was removed, with Undo", async () => {
    listCommands(appClient(), "list", me).remove("milk");

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Milk removed");
    await vi.waitFor(() => expect(api.deleteItem).toHaveBeenCalledExactlyOnceWith("list", "milk"), {
      interval: 1,
    });
  });
});

describe("clearing ticked items", () => {
  it("counts what it cleared and names them", () => {
    listCommands(appClient(), "list", me).clearChecked();

    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Cleared 2 ticked items",
      expect.any(Function),
      { detail: "Milk, Eggs" },
    );
  });

  it("ends the viewer's own trip on screen, as the API does, and says so", () => {
    const queryClient = appClient(undefined, tripBy(me));
    listCommands(queryClient, "list", me).clearChecked();

    expect(shownTrip(queryClient)).toBeNull();
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Cleared 2 ticked items · trip ended");
  });

  it("says Done shopping when the trip's clear leaves nothing to get", () => {
    listCommands(appClient([milk, eggs], tripBy(me)), "list", me).clearChecked();

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Done shopping · cleared 2 ticked items");
  });

  it("leaves the others out with things still to get, and says so", () => {
    const sam = { id: "sam", name: "Sam Shopper" };
    const queryClient = appClient(undefined, tripBy(me, sam));
    listCommands(queryClient, "list", me).clearChecked();

    expect(shownTrip(queryClient)?.shoppers.map((shopper) => shopper.id)).toEqual(["sam"]);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe(
      "Cleared 2 ticked items · Sam's still out",
    );
  });

  it("leaves a housemate's trip running when someone at home clears", () => {
    const sam = { id: "sam", name: "Sam" };
    const queryClient = appClient(undefined, tripBy(sam));
    listCommands(queryClient, "list", me).clearChecked();

    expect(shownTrip(queryClient)?.shopper).toEqual(sam);
  });
});

describe("the lists", () => {
  it("says a list was deleted when its page was left to delete it", async () => {
    manageListCommands(appClient()).remove(
      { id: "list", name: "Groceries" },
      { leftItsPage: true },
    );

    expect(notify).toHaveBeenCalledExactlyOnceWith("Groceries deleted");
    await vi.waitFor(() => expect(api.deleteList).toHaveBeenCalledExactlyOnceWith("list"), {
      interval: 1,
    });
  });
});

describe("moving an item to another aisle", () => {
  it("keeps the name in that aisle on every list, with Undo", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(aislesQuery().queryKey, []);
    listCommands(queryClient, "list", me).edit(milk, {
      name: "Oat milks",
      quantity: "2",
      aisle: "Pantry",
    });

    expect(queryClient.getQueryData(aislesQuery().queryKey)).toEqual([
      { name: "oat milk", aisle: "Pantry" },
    ]);
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Oat milks moved to Pantry",
      expect.any(Function),
      { detail: "On every list, for everyone" },
    );
    await vi.waitFor(
      () => expect(api.setAisle).toHaveBeenCalledExactlyOnceWith("oat milk", "Pantry"),
      { interval: 1 },
    );
  });

  it("forgets the move when it's put back where its name points", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(aislesQuery().queryKey, [{ name: "milk", aisle: "Pantry" }]);
    listCommands(queryClient, "list", me).edit(milk, { ...milk, aisle: "Dairy & Eggs" });

    expect(queryClient.getQueryData(aislesQuery().queryKey)).toEqual([]);
    await vi.waitFor(() => expect(api.setAisle).toHaveBeenCalledExactlyOnceWith("milk", null), {
      interval: 1,
    });
  });

  it("is still sent before the household's moves have loaded, without an Undo that could lose one", async () => {
    const queryClient = appClient();
    listCommands(queryClient, "list", me).edit(milk, { ...milk, aisle: "Pantry" });

    expect(offerUndo).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(api.setAisle).toHaveBeenCalledExactlyOnceWith("milk", "Pantry"), {
      interval: 1,
    });
  });

  it("sends nothing when it's in that aisle already", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(aislesQuery().queryKey, []);
    listCommands(queryClient, "list", me).edit(milk, { ...milk, aisle: "Dairy & Eggs" });
    await settled();

    expect(api.setAisle).not.toHaveBeenCalled();
    expect(api.updateItem).not.toHaveBeenCalled();
  });
});

describe("sorting a list's aisles", () => {
  const shopOrder: Category[] = ["Bakery", ...CATEGORIES.filter((aisle) => aisle !== "Bakery")];

  it("saves the order on the list, with Undo", async () => {
    const queryClient = appClient();
    listCommands(queryClient, "list", me).sortAisles(shopOrder);

    expect(queryClient.getQueryData(listQuery("list").queryKey)?.aisleOrder).toEqual(shopOrder);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Aisles sorted for Groceries");
    await vi.waitFor(
      () => expect(api.setAisleOrder).toHaveBeenCalledExactlyOnceWith("list", shopOrder),
      { interval: 1 },
    );
  });

  it("saves the usual order as none, so aisles added later find their place", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(
      listQuery("list").queryKey,
      (list) => list && { ...list, aisleOrder: shopOrder },
    );
    listCommands(queryClient, "list", me).sortAisles(CATEGORIES);

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Groceries is back in the usual order");
    await vi.waitFor(
      () => expect(api.setAisleOrder).toHaveBeenCalledExactlyOnceWith("list", null),
      { interval: 1 },
    );
  });

  it("sends nothing when the order didn't change", async () => {
    listCommands(appClient(), "list", me).sortAisles(CATEGORIES);
    await settled();

    expect(api.setAisleOrder).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

function sortByAisle(queryClient: QueryClient) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.sortByAisle;
}

describe("switching a list's aisles off or on", () => {
  const diy = ["Outlet cover", "Wall plugs", "Light bulbs"].map((name) => ({
    ...bread,
    id: name,
    name,
  }));

  it("turns a grocery list's aisles off for everyone, with Undo that turns them back on", async () => {
    const queryClient = appClient();
    listCommands(queryClient, "list", me).switchAisles();

    expect(sortByAisle(queryClient)).toBe(false);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Groceries shows A to Z now");
    await vi.waitFor(
      () => expect(api.setSortByAisle).toHaveBeenCalledExactlyOnceWith("list", false),
      { interval: 1 },
    );

    vi.mocked(offerUndo).mock.lastCall?.[1]();
    expect(sortByAisle(queryClient)).toBeNull();
    await vi.waitFor(() => expect(api.setSortByAisle).toHaveBeenLastCalledWith("list", null), {
      interval: 1,
    });
  });

  it("sorts a plain list into aisles when someone asks for them", async () => {
    const queryClient = appClient(diy);
    listCommands(queryClient, "list", me).switchAisles();

    expect(sortByAisle(queryClient)).toBe(true);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Groceries shows aisles now");
    await vi.waitFor(
      () => expect(api.setSortByAisle).toHaveBeenCalledExactlyOnceWith("list", true),
      { interval: 1 },
    );
  });

  it("stores no choice when switching back to what the items say, so the list follows them again", async () => {
    const queryClient = appClient(diy);
    queryClient.setQueryData(
      listQuery("list").queryKey,
      (list) => list && { ...list, sortByAisle: true },
    );
    listCommands(queryClient, "list", me).switchAisles();

    expect(sortByAisle(queryClient)).toBeNull();
    await vi.waitFor(
      () => expect(api.setSortByAisle).toHaveBeenCalledExactlyOnceWith("list", null),
      { interval: 1 },
    );
    // Undo puts back the choice there was
    vi.mocked(offerUndo).mock.lastCall?.[1]();
    expect(sortByAisle(queryClient)).toBe(true);
  });

  it("reads a list an older app cached, without the field, by its items", async () => {
    const queryClient = appClient(diy);
    // What an older build saved: the list without the field
    const cached = queryClient.getQueryData(listQuery("list").queryKey);
    if (cached) Reflect.deleteProperty(cached, "sortByAisle");
    listCommands(queryClient, "list", me).switchAisles();

    await vi.waitFor(
      () => expect(api.setSortByAisle).toHaveBeenCalledExactlyOnceWith("list", true),
      { interval: 1 },
    );
  });
});

describe("an item's photo", () => {
  const photo = new Blob(["outlet cover"], { type: "image/webp" });
  const picked = new Blob(["a 4 MB photo from the camera"], { type: "image/heic" });
  // What shrink-image.ts does in a browser
  const shrink = async (blob: Blob) =>
    blob === picked ? photo : Promise.reject(new Error("HEIC"));

  it("shows at once, is kept on the device, and uploads from there", async () => {
    const queryClient = appClient();
    expect(await listCommands(queryClient, "list", me).addPhoto("bread", picked, shrink)).toBe(
      "added",
    );

    const photoId = shown(queryClient, "bread")?.photoId ?? "";
    expect(photoId).not.toBe("");
    expect(await photoStore.get(photoId)).toBe(photo);
    expect(queryClient.getQueryData(photoQuery(photoId).queryKey)).toBe(photo);
    await vi.waitFor(
      () =>
        expect(api.uploadItemPhoto).toHaveBeenCalledExactlyOnceWith(
          { listId: "list", itemId: "bread", photoId },
          photo,
        ),
      { interval: 1 },
    );
  });

  it("takes the place of the one the item had, without a toast over the open sheet", async () => {
    const queryClient = appClient([{ ...bread, photoId: "old" }]);
    await listCommands(queryClient, "list", me).addPhoto("bread", picked, shrink);

    expect(shown(queryClient, "bread")?.photoId).not.toBe("old");
    expect(offerUndo).not.toHaveBeenCalled();
  });

  it("goes back off the item when the upload is turned down", async () => {
    api.uploadItemPhoto.mockRejectedValue(new Error("PHOTO_LIMIT_REACHED"));
    const queryClient = appClient();
    await listCommands(queryClient, "list", me).addPhoto("bread", picked, shrink);

    await vi.waitFor(() => expect(shown(queryClient, "bread")?.photoId).toBeNull(), {
      interval: 1,
    });
  });

  it("changes nothing when the photo can't be read", async () => {
    const queryClient = appClient();
    const unreadable = new Blob(["not a photo"]);
    expect(await listCommands(queryClient, "list", me).addPhoto("bread", unreadable, shrink)).toBe(
      "unreadable",
    );
    await settled();

    expect(shown(queryClient, "bread")?.photoId).toBeNull();
    expect(api.uploadItemPhoto).not.toHaveBeenCalled();
  });

  it("is taken off without a toast over the sheet, and put back by the sheet's Undo", async () => {
    const queryClient = appClient([{ ...bread, photoId: "cover" }]);
    const commands = listCommands(queryClient, "list", me);
    commands.removePhoto("bread");

    expect(shown(queryClient, "bread")?.photoId).toBeNull();
    expect(offerUndo).not.toHaveBeenCalled();
    await vi.waitFor(
      () =>
        expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "bread", { photoId: null }),
      { interval: 1 },
    );

    commands.putPhotoBack("bread", "cover");
    expect(shown(queryClient, "bread")?.photoId).toBe("cover");
    await vi.waitFor(
      () => expect(api.updateItem).toHaveBeenLastCalledWith("list", "bread", { photoId: "cover" }),
      { interval: 1 },
    );
  });

  it("stays on the phone after its item is removed, so an Undo made offline brings it back", async () => {
    const queryClient = appClient([{ ...bread, photoId: "cover" }]);
    await photoStore.put("cover", photo);
    followListPhotos(queryClient);
    onlineManager.setOnline(false);
    try {
      listCommands(queryClient, "list", me).remove("bread");
      // The pass that follows the list changing finds no list with the photo
      await keepPhotosOf(queryClient, []);

      vi.mocked(offerUndo).mock.lastCall?.[1]();

      expect(shown(queryClient, "bread")?.photoId).toBe("cover");
      expect(await photoStore.get("cover")).toBe(photo);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("does nothing for an item without a photo", async () => {
    listCommands(appClient(), "list", me).removePhoto("bread");
    await settled();

    expect(api.updateItem).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});
