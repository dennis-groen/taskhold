// What shopping's changes do to a list. Showing, rolling back, ordering and keeping changes on the
// device are lib/offline-changes.ts's, and tested there.
import { QueryClient, hydrate, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges, runChange } from "@/lib/offline-changes.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery, listsQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  createList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  renameList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  forgetHistory: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  uploadItemPhoto: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearCheckedItems: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  fetchHistory: vi.fn(),
  fetchList: vi.fn(),
  fetchLists: vi.fn(),
}));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

import { changeFailed } from "@/lib/feedback.ts";

const me = { id: "me", name: "Me" };
const milk = {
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
const bread = {
  ...milk,
  id: "bread",
  name: "Bread",
  checked: false,
  checkedBy: null,
  checkedAt: null,
};
const list: ShoppingList = {
  id: "list",
  name: "Groceries",
  items: [milk, bread],
  trip: null,
  aisleOrder: null,
  sortByAisle: null,
};

function appClient() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  queryClient.setQueryData(listQuery("list").queryKey, list);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: 2, openCount: 1 },
  ]);
  return queryClient;
}

function listNames(queryClient: QueryClient) {
  return queryClient.getQueryData(listsQuery().queryKey)?.map((summary) => summary.name);
}

function shown(queryClient: QueryClient) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.items;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.createList.mockResolvedValue({});
  api.renameList.mockResolvedValue(undefined);
  api.deleteList.mockResolvedValue(undefined);
  api.addItem.mockResolvedValue({});
  api.updateItem.mockResolvedValue({});
  api.deleteItem.mockResolvedValue({});
  api.forgetHistory.mockResolvedValue(1);
});

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("shopping changes", () => {
  it("shows a tick with who made it, and sends only the tick", async () => {
    const queryClient = appClient();
    await runChange(queryClient, shoppingChanges.toggle, {
      listId: "list",
      itemId: "bread",
      checked: true,
      by: me,
    });

    expect(shown(queryClient)?.[1]).toMatchObject({ checked: true, checkedBy: me });
    expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "bread", { checked: true });
  });

  it("sends a tick and its untick one after the other, in the order they were made", async () => {
    const queryClient = appClient();
    const answers: ((value: unknown) => void)[] = [];
    api.updateItem.mockReturnValueOnce(
      new Promise((resolve) => {
        answers.push(resolve);
      }),
    );
    const item = { listId: "list", itemId: "bread", by: me };

    const tick = runChange(queryClient, shoppingChanges.toggle, { ...item, checked: true });
    const untick = runChange(queryClient, shoppingChanges.toggle, { ...item, checked: false });
    await vi.waitFor(() => expect(api.updateItem).toHaveBeenCalled(), { interval: 1 });
    // The untick waits for the tick's answer
    expect(api.updateItem).toHaveBeenCalledTimes(1);

    answers[0]?.({});
    await Promise.all([tick, untick]);
    expect(api.updateItem.mock.calls.map((call) => call[2])).toEqual([
      { checked: true },
      { checked: false },
    ]);
  });

  it("runs adds in order with the other changes, so a tick can't arrive before its item", () => {
    expect(shoppingChanges.add.ordered).toBe(true);
    expect(shoppingChanges.toggle.ordered).toBe(true);
  });

  it("puts a removed item back with its id, still ticked, when someone taps Undo", async () => {
    const queryClient = appClient();
    await runChange(
      queryClient,
      shoppingChanges.remove,
      { listId: "list", itemId: "milk" },
      { message: "Milk removed" },
    );
    expect(shown(queryClient)).toEqual([bread]);

    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await vi.waitFor(() => expect(api.updateItem).toHaveBeenCalled(), { interval: 1 });

    expect(api.addItem).toHaveBeenCalledExactlyOnceWith("list", {
      id: "milk",
      name: "Milk",
      quantity: "2",
    });
    expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "milk", { checked: true });
    expect(shown(queryClient)).toEqual([milk, bread]);
  });

  it("offers nothing to undo when nothing was ticked", async () => {
    const queryClient = new QueryClient();
    registerChanges(queryClient, shoppingChanges);
    queryClient.setQueryData(listQuery("list").queryKey, { ...list, items: [bread] });

    await runChange(
      queryClient,
      shoppingChanges.clearChecked,
      { listId: "list" },
      { message: "Cleared" },
    );
    expect(offerUndo).not.toHaveBeenCalled();
  });

  it("clears only the ticked items it names, and all of them for a clear waiting from an older app", async () => {
    const eggs = { ...milk, id: "eggs", name: "Eggs" };
    const queryClient = appClient();
    const showTicked = () =>
      queryClient.setQueryData(listQuery("list").queryKey, { ...list, items: [milk, eggs, bread] });

    showTicked();
    await runChange(queryClient, shoppingChanges.clearChecked, {
      listId: "list",
      itemIds: ["milk"],
    });
    expect(shown(queryClient)).toEqual([eggs, bread]);
    expect(api.clearCheckedItems).toHaveBeenLastCalledWith("list", ["milk"]);

    showTicked();
    await runChange(queryClient, shoppingChanges.clearChecked, { listId: "list" });
    expect(shown(queryClient)).toEqual([bread]);
    expect(api.clearCheckedItems).toHaveBeenLastCalledWith("list", undefined);
  });

  it("sends a removal again when its answer got lost", async () => {
    vi.useFakeTimers();
    try {
      const queryClient = appClient();
      api.deleteItem.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      const removed = runChange(queryClient, shoppingChanges.remove, {
        listId: "list",
        itemId: "milk",
      });
      await vi.advanceTimersByTimeAsync(5_000);
      await removed;
      expect(api.deleteItem).toHaveBeenCalledTimes(2);
      expect(shown(queryClient)).toEqual([bread]);
      expect(changeFailed).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a new list straight away, made with the app's id, before the items added to it", async () => {
    const queryClient = appClient();
    const made = runChange(queryClient, shoppingChanges.createList, { id: "new", name: "Market" });
    const added = runChange(queryClient, shoppingChanges.add, {
      listId: "new",
      id: "eggs",
      name: "Eggs",
      quantity: null,
      by: me,
    });
    await vi.waitFor(() => expect(listNames(queryClient)).toEqual(["Groceries", "Market"]), {
      interval: 1,
    });

    await Promise.all([made, added]);
    expect(api.createList).toHaveBeenCalledExactlyOnceWith({ id: "new", name: "Market" });
    expect(api.createList.mock.invocationCallOrder[0]).toBeLessThan(
      api.addItem.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("takes a new list back off the overview when the API turns it down", async () => {
    const queryClient = appClient();
    api.createList.mockRejectedValueOnce(new Error("LIST_LIMIT_REACHED"));
    const made = runChange(queryClient, shoppingChanges.createList, { id: "new", name: "Market" });
    // Seeded synchronously so navigating to the new list straight away sees it
    expect(queryClient.getQueryData(listQuery("new").queryKey)).toEqual({
      id: "new",
      name: "Market",
      items: [],
      trip: null,
      aisleOrder: null,
      sortByAisle: null,
    });

    await expect(made).rejects.toThrow();
    expect(listNames(queryClient)).toEqual(["Groceries"]);
    expect(queryClient.getQueryData(listQuery("new").queryKey)).toBeUndefined();
  });

  it("shows a list's new name on both the list and overview, and rolls both back on failure", async () => {
    const queryClient = appClient();
    await runChange(queryClient, shoppingChanges.renameList, { listId: "list", name: "Market" });

    expect(queryClient.getQueryData(listQuery("list").queryKey)?.name).toBe("Market");
    expect(listNames(queryClient)).toEqual(["Market"]);
    expect(api.renameList).toHaveBeenCalledExactlyOnceWith("list", "Market");

    api.renameList.mockRejectedValueOnce(new Error("Nope"));
    await expect(
      runChange(queryClient, shoppingChanges.renameList, { listId: "list", name: "Broken" }),
    ).rejects.toThrow();
    expect(queryClient.getQueryData(listQuery("list").queryKey)?.name).toBe("Market");
    expect(listNames(queryClient)).toEqual(["Market"]);
  });

  it("takes a deleted list off the overview and cache, and restores both on failure", async () => {
    const queryClient = appClient();
    api.deleteList.mockRejectedValueOnce(new Error("Nope"));
    const failed = runChange(queryClient, shoppingChanges.deleteList, { listId: "list" });
    expect(listNames(queryClient)).toEqual([]);
    expect(queryClient.getQueryData(listQuery("list").queryKey)).toBeUndefined();

    await expect(failed).rejects.toThrow();
    expect(listNames(queryClient)).toEqual(["Groceries"]);
    expect(queryClient.getQueryData(listQuery("list").queryKey)).toEqual(list);

    await runChange(queryClient, shoppingChanges.deleteList, { listId: "list" });
    expect(listNames(queryClient)).toEqual([]);
    expect(queryClient.getQueryData(listQuery("list").queryKey)).toBeUndefined();
    expect(api.deleteList).toHaveBeenLastCalledWith("list");
    expect(shoppingChanges.deleteList.options(queryClient).meta.idempotent).toBe(true);
  });

  it("keeps overview counts in sync across add, toggle, remove, clearChecked and restore", async () => {
    const queryClient = appClient();
    const summary = () => queryClient.getQueryData(listsQuery().queryKey)?.[0];

    await runChange(queryClient, shoppingChanges.add, {
      listId: "list",
      id: "eggs",
      name: "Eggs",
      quantity: null,
      by: me,
    });
    expect(summary()).toMatchObject({ itemCount: 3, openCount: 2 });

    await runChange(queryClient, shoppingChanges.toggle, {
      listId: "list",
      itemId: "eggs",
      checked: true,
      by: me,
    });
    expect(summary()).toMatchObject({ itemCount: 3, openCount: 1 });

    // Removing a checked item drops itemCount only, leaving openCount intact
    await runChange(
      queryClient,
      shoppingChanges.remove,
      { listId: "list", itemId: "milk" },
      { message: "Milk removed" },
    );
    expect(summary()).toMatchObject({ itemCount: 2, openCount: 1 });

    // Undoing via restore brings the checked item back into itemCount only
    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await vi.waitFor(() => expect(summary()).toMatchObject({ itemCount: 3, openCount: 1 }), {
      interval: 1,
    });

    await runChange(queryClient, shoppingChanges.clearChecked, { listId: "list" });
    expect(summary()).toMatchObject({ itemCount: 1, openCount: 1 });
  });

  it("adjusts overview counts when the list isn't cached, and rolls back on failure", async () => {
    const queryClient = new QueryClient();
    registerChanges(queryClient, shoppingChanges);
    queryClient.setQueryData(listsQuery().queryKey, [
      { id: "list", name: "Groceries", itemCount: 2, openCount: 1 },
    ]);
    const summary = () => queryClient.getQueryData(listsQuery().queryKey)?.[0];

    api.addItem.mockRejectedValueOnce(new Error("Full"));
    const failedAdd = runChange(queryClient, shoppingChanges.add, {
      listId: "list",
      id: "eggs",
      name: "Eggs",
      quantity: null,
      by: me,
    });
    expect(summary()).toMatchObject({ itemCount: 3, openCount: 2 });
    await expect(failedAdd).rejects.toThrow();
    expect(summary()).toMatchObject({ itemCount: 2, openCount: 1 });

    await runChange(queryClient, shoppingChanges.remove, { listId: "list", itemId: "bread" });
    expect(summary()).toMatchObject({ itemCount: 1, openCount: 0 });
  });

  it("takes forgotten items out of Buy again history straight away", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(historyQuery().queryKey, [
      {
        name: "Bananas",
        quantity: "6",
        trips: 3,
        firstBoughtAt: "2026-10-01T12:00:00Z",
        lastBoughtAt: "2026-11-01T12:00:00Z",
        listIds: ["list"],
        pairedWith: [],
      },
      {
        name: "Milk",
        quantity: "2",
        trips: 5,
        firstBoughtAt: "2026-10-01T12:00:00Z",
        lastBoughtAt: "2026-11-01T12:00:00Z",
        listIds: ["list"],
        pairedWith: [],
      },
    ]);

    await runChange(queryClient, shoppingChanges.forgetHistory, { names: ["Banana", "Bananas"] });

    expect(queryClient.getQueryData(historyQuery().queryKey)?.map((item) => item.name)).toEqual([
      "Milk",
    ]);
    expect(api.forgetHistory).toHaveBeenCalledExactlyOnceWith(["Banana", "Bananas"]);
  });

  it("still sends a tick that an earlier version of the app saved on the device", async () => {
    onlineManager.setOnline(false);
    const queryClient = appClient();
    // As the app saved it before changes had their own module: same key, same variables
    hydrate(queryClient, {
      queries: [],
      mutations: [
        {
          mutationKey: ["shopping", "change", "toggle"],
          meta: { idempotent: true },
          state: {
            context: { previous: list },
            data: undefined,
            error: null,
            failureCount: 0,
            failureReason: null,
            isPaused: true,
            status: "pending",
            variables: { listId: "list", itemId: "bread", checked: true, by: me },
            submittedAt: 0,
          },
        },
      ],
    });

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();

    expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "bread", { checked: true });
  });

  it("puts a removed item back with its photo, and one saved before photos without", async () => {
    const queryClient = appClient();
    const covered = { ...bread, photoId: "cover" };
    await runChange(queryClient, shoppingChanges.restore, { listId: "list", items: [covered] });
    expect(api.addItem).toHaveBeenLastCalledWith("list", {
      id: "bread",
      name: "Bread",
      quantity: "2",
      photoId: "cover",
    });

    // As an app from before photos saved it on the device: its items have no photoId
    const { photoId: _none, ...saved } = bread;
    onlineManager.setOnline(false);
    hydrate(queryClient, {
      queries: [],
      mutations: [
        {
          mutationKey: ["shopping", "change", "restore"],
          meta: { idempotent: true },
          state: {
            context: undefined,
            data: undefined,
            error: null,
            failureCount: 0,
            failureReason: null,
            isPaused: true,
            status: "pending",
            variables: { listId: "list", items: [saved] },
            submittedAt: 0,
          },
        },
      ],
    });
    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    expect(api.addItem).toHaveBeenLastCalledWith("list", {
      id: "bread",
      name: "Bread",
      quantity: "2",
    });
  });

  it("takes a photo back off its item, with a notice, when it's no longer on the device", async () => {
    const queryClient = appClient();
    const upload = runChange(queryClient, shoppingChanges.addPhoto, {
      listId: "list",
      itemId: "bread",
      photoId: "gone",
    });
    expect(shown(queryClient)?.find((item) => item.id === "bread")?.photoId).toBe("gone");

    await expect(upload).rejects.toThrow();
    expect(api.uploadItemPhoto).not.toHaveBeenCalled();
    expect(shown(queryClient)?.find((item) => item.id === "bread")?.photoId).toBeNull();
    expect(vi.mocked(changeFailed).mock.lastCall?.[1]).toBe(
      "Couldn't save the photo. Try adding it again.",
    );
  });
});
