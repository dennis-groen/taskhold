// Putting a meal's ingredients on a list (Send to list on the meals page): each line read as quick
// add reads it, anything already waiting left as it is, ticked things unticked, one Undo for all.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { inform, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import { listHolding, neededItems, sendLines } from "./send-lines.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  fetchList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  createList: vi.fn(),
  renameList: vi.fn(),
  deleteList: vi.fn(),
  forgetHistory: vi.fn(),
  clearCheckedItems: vi.fn(),
  fetchHistory: vi.fn(),
  fetchLists: vi.fn(),
}));
vi.mock("@/lib/feedback.ts", () => ({
  changeFailed: vi.fn(),
  offerUndo: vi.fn(),
  inform: vi.fn(),
}));

const me = { id: "me", name: "Me" };

function item(fields: Partial<ShoppingItem> & Pick<ShoppingItem, "id" | "name">): ShoppingItem {
  return {
    quantity: null,
    checked: false,
    addedBy: me,
    checkedBy: null,
    checkedAt: null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
    ...fields,
  };
}

function setup(items: ShoppingItem[]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items,
    trip: null,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  return queryClient;
}

const itemsOn = (queryClient: QueryClient) =>
  queryClient.getQueryData(listQuery("list").queryKey)?.items ?? [];
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("what lines ask for", () => {
  it("counts a one written down for each meal, and keeps the lines behind each thing", () => {
    expect(neededItems(["1 onion", "1 onion", "salt", "Salt"], [])).toMatchObject([
      { name: "onion", needed: "2", lines: ["1 onion", "1 onion"], mismatch: null },
      { name: "salt", needed: null, mismatch: null },
    ]);
  });

  it("says so when a sum is too long for an item to hold", () => {
    const [milk] = neededItems(["12 bottles milk", "200 g milk", "3 cartons milk"], []);
    expect(milk?.mismatch).toEqual({
      listed: "12 bottles + 200 g",
      needed: "12 bottles + 200 g + 3 cartons",
    });
  });
});

function mismatchOf(line: string, quantity: string | null) {
  return neededItems([line], [item({ id: "x", name: "Eggs", quantity })])[0]?.mismatch;
}

describe("what's on the list already", () => {
  it("says nothing when it covers what's needed", () => {
    expect(mismatchOf("6 eggs", "12")).toBeNull();
    expect(mismatchOf("eggs", "12")).toBeNull();
  });

  it("gives both amounts when it falls short or can't be compared", () => {
    expect(mismatchOf("6 eggs", "4")).toEqual({ listed: "4", needed: "6" });
    expect(mismatchOf("6 eggs", "1 box")).toEqual({ listed: "1 box", needed: "6" });
  });

  it("counts what's added and what's put back, and not what's waiting", async () => {
    const queryClient = setup([
      item({ id: "eggs", name: "Eggs", quantity: "12", checked: true, checkedBy: me }),
      item({ id: "milk", name: "Milk", quantity: "2" }),
    ]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["6 eggs", "1 milk", "Feta"],
    });
    await settled();

    expect(itemsOn(queryClient).filter((i) => !i.checked)).toHaveLength(3);
    expect(itemsOn(queryClient).find((i) => i.id === "eggs")?.quantity).toBe("12");
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Added 2 to Groceries",
      expect.any(Function),
      {
        detail: "1 already there",
      },
    );
  });
});

const tick = (on: ShoppingItem) => ({ ...on, checked: true, checkedBy: me });
const listOf = (id: string, items: ShoppingItem[]) => ({ id, name: id, items });

describe("a list that has everything already", () => {
  const onion = item({ id: "onion", name: "Onion", quantity: "1" });
  const feta = item({ id: "feta", name: "Feta" });

  it("is the first where it's all waiting, with the amounts that fall short", () => {
    const lists = [listOf("Market", [feta]), listOf("Groceries", [onion, feta])];
    expect(listHolding(["feta", "2 onions"], lists)).toEqual({
      list: lists[1],
      short: ["Onion: 1 on the list, 2 needed"],
      inCart: "none",
    });
  });

  it("says how much of it is in the cart, and goes by a list where it's all waiting first", () => {
    const some = listOf("Market", [onion, tick(feta)]);
    const all = listOf("Drugstore", [tick(onion), tick(feta)]);
    expect(listHolding(["feta", "onion"], [some])).toMatchObject({ inCart: "some" });
    expect(listHolding(["feta", "onion"], [all])).toMatchObject({ inCart: "all" });
    const waiting = listOf("Groceries", [onion, feta]);
    expect(listHolding(["feta", "onion"], [some, waiting])?.list).toBe(waiting);
  });

  it("isn't one where something is missing, or with nothing asked for", () => {
    expect(listHolding(["feta", "onion"], [listOf("Groceries", [onion])])).toBeNull();
    expect(listHolding([], [listOf("Groceries", [onion])])).toBeNull();
  });
});

describe("sending a meal's ingredients to a list", () => {
  it("adds what's missing with its amount, skips what's waiting and unticks what's ticked", async () => {
    const queryClient = setup([
      item({ id: "onion", name: "Onion", quantity: "1" }),
      item({ id: "feta", name: "Feta", checked: true, checkedBy: me }),
    ]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["2 onions", "feta", "500 g minced beef", "Basil", "basil"],
    });
    await settled();

    const items = itemsOn(queryClient);
    expect(items.find((i) => i.id === "onion")).toMatchObject({ quantity: "1", checked: false });
    expect(items.find((i) => i.id === "feta")?.checked).toBe(false);
    expect(items.filter((i) => i.name === "minced beef")).toMatchObject([{ quantity: "500 g" }]);
    expect(items.filter((i) => i.name.toLowerCase() === "basil")).toHaveLength(1);
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Added 3 to Groceries",
      expect.any(Function),
      {
        detail: "1 already there. Onion: 1 on the list, 2 needed.",
      },
    );
  });

  it("adds up the amounts of one thing written on several lines", async () => {
    const queryClient = setup([]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["Onion", "200 g butter", "2 onions", "100 g butter"],
    });
    await settled();

    const added = itemsOn(queryClient);
    expect(new Map(added.map(({ name, quantity }) => [name, quantity]))).toEqual(
      new Map([
        ["Onion", "3"],
        ["butter", "300 g"],
      ]),
    );
    expect(added).toHaveLength(2);
  });

  it("says both amounts when something waiting has another one, and leaves it alone", async () => {
    const queryClient = setup([
      item({ id: "onion", name: "Onion" }),
      item({ id: "flour", name: "Flour", quantity: "500 g" }),
      item({ id: "eggs", name: "Eggs", quantity: "6" }),
    ]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["2 onions", "1 kg flour", "6 eggs", "Basil"],
    });
    await settled();

    expect(itemsOn(queryClient).find((i) => i.id === "onion")?.quantity).toBeNull();
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Added 1 to Groceries",
      expect.any(Function),
      {
        detail:
          "3 already there. Onion: no amount on the list, 2 needed. Flour: 500 g on the list, 1 kg needed.",
      },
    );
  });

  it("takes every one of them back with Undo", async () => {
    const queryClient = setup([item({ id: "feta", name: "Feta", checked: true, checkedBy: me })]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["feta", "Basil"],
    });
    await settled();
    vi.mocked(offerUndo).mock.calls[0]?.[1]();
    await settled();

    expect(itemsOn(queryClient)).toMatchObject([{ id: "feta", checked: true }]);
  });

  it("says so when everything is waiting already", async () => {
    const queryClient = setup([item({ id: "basil", name: "Basil" })]);
    await sendLines(queryClient, {
      listId: "list",
      listName: "Groceries",
      viewer: me,
      lines: ["basil"],
    });

    expect(inform).toHaveBeenCalledExactlyOnceWith("Everything's on Groceries already");
    expect(api.addItem).not.toHaveBeenCalled();
  });

  it("fetches a list that isn't on the device first", async () => {
    const queryClient = new QueryClient();
    registerChanges(queryClient, shoppingChanges);
    api.fetchList.mockResolvedValue({ id: "other", name: "Market", items: [], trip: null });
    await sendLines(queryClient, {
      listId: "other",
      listName: "Market",
      viewer: me,
      lines: ["Leeks"],
    });

    expect(api.fetchList).toHaveBeenCalledWith("other");
    expect(offerUndo).toHaveBeenCalledWith("Added 1 to Market", expect.any(Function), {
      detail: undefined,
    });
  });
});
