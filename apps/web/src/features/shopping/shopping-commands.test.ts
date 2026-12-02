// What each thing a person does to a shopping list, or to the lists, sends and says. What the
// changes do to the list is shopping.changes.test.ts's.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { notify, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listCommands, manageListCommands, namesOf } from "./shopping-commands.ts";
import { listQuery, listsQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  createList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  renameList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearCheckedItems: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  addItem: vi.fn(),
  forgetHistory: vi.fn(),
  fetchHistory: vi.fn(),
  fetchList: vi.fn(),
  fetchLists: vi.fn(),
}));
vi.mock("@/lib/feedback.ts", () => ({
  changeFailed: vi.fn(),
  offerUndo: vi.fn(),
  notify: vi.fn(),
}));

const me = { id: "me", name: "Me" };
const item = {
  id: "milk",
  name: "Milk",
  quantity: "2",
  checked: true,
  addedBy: me,
  checkedBy: me,
  checkedAt: "2026-11-01T12:30:00Z",
  createdAt: "2026-11-01T12:00:00Z",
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

function appClient(items = [milk, eggs, bread]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = { id: "list", name: "Groceries", items, trip: null };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: items.length, openCount: 1 },
  ]);
  return queryClient;
}

function shown(queryClient: QueryClient, id: string) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.items.find((i) => i.id === id);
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
    await vi.waitFor(() =>
      expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "bread", { checked: true }),
    );
  });

  it("sends only the fields an edit changed", async () => {
    listCommands(appClient(), "list", me).edit(milk, { name: "Oat milk", quantity: "2" });

    await vi.waitFor(() =>
      expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "milk", { name: "Oat milk" }),
    );
  });

  it("sends nothing for an edit that changed nothing", async () => {
    listCommands(appClient(), "list", me).edit(milk, { name: "Milk", quantity: "2" });
    await settled();

    expect(api.updateItem).not.toHaveBeenCalled();
  });

  it("can have its amount taken away", async () => {
    listCommands(appClient(), "list", me).edit(milk, { name: "Milk", quantity: null });

    await vi.waitFor(() =>
      expect(api.updateItem).toHaveBeenCalledExactlyOnceWith("list", "milk", { quantity: null }),
    );
  });

  it("says which item was removed, with Undo", async () => {
    listCommands(appClient(), "list", me).remove("milk");

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Milk removed");
    await vi.waitFor(() => expect(api.deleteItem).toHaveBeenCalledExactlyOnceWith("list", "milk"));
  });

  it("does nothing for an item that's already gone", async () => {
    listCommands(appClient(), "list", me).remove("gone");
    await settled();

    expect(api.deleteItem).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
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

  it("says one in the singular", () => {
    listCommands(appClient([milk, bread]), "list", me).clearChecked();

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Cleared 1 ticked item");
  });

  it("does nothing when nothing is ticked", async () => {
    listCommands(appClient([bread]), "list", me).clearChecked();
    await settled();

    expect(api.clearCheckedItems).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

describe("the lists", () => {
  it("makes a list with an id of its own, and returns it so it can be opened", async () => {
    const id = manageListCommands(appClient()).create("Hardware");

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() =>
      expect(api.createList).toHaveBeenCalledExactlyOnceWith({ id, name: "Hardware" }),
    );
  });

  it("says a list was deleted when its page was left to delete it", async () => {
    manageListCommands(appClient()).remove(
      { id: "list", name: "Groceries" },
      { leftItsPage: true },
    );

    expect(notify).toHaveBeenCalledExactlyOnceWith("Groceries deleted");
    await vi.waitFor(() => expect(api.deleteList).toHaveBeenCalledExactlyOnceWith("list"));
  });

  it("says nothing when the list was deleted from the overview, where its row goes", async () => {
    manageListCommands(appClient()).remove(
      { id: "list", name: "Groceries" },
      { leftItsPage: false },
    );

    expect(notify).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(api.deleteList).toHaveBeenCalledExactlyOnceWith("list"));
  });
});

describe("namesOf", () => {
  it("names up to three, then counts the rest", () => {
    expect(namesOf(["Bananas", "Lemons"])).toBe("Bananas, Lemons");
    expect(namesOf(["Bananas", "Lemons", "Oat milk", "Eggs", "Rice"])).toBe(
      "Bananas, Lemons, Oat milk and 2 more",
    );
  });
});
