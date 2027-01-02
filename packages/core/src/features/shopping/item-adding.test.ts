import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerChanges } from "../../lib/offline-changes.ts";

import { itemAdding, NOTHING_ADDED, type AddingState } from "./item-adding.ts";
import type { BoughtItem, ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery, listsQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  createList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  renameList: vi.fn(),
  forgetHistory: vi.fn(),
  clearCheckedItems: vi.fn(),
  fetchHistory: vi.fn(),
  fetchList: vi.fn(),
  fetchLists: vi.fn(),
}));

const me = { id: "me", name: "Alex Smit" };
const noor = { id: "noor", name: "Noor Bakker" };

function item(name: string, fields: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: name,
    name,
    quantity: null,
    checked: false,
    addedBy: noor,
    checkedBy: null,
    checkedAt: null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
    ...fields,
  };
}

const ticked = { checked: true, checkedBy: noor, checkedAt: "2026-11-01T12:30:00Z" };

function setup(items: ShoppingItem[] | null, history: BoughtItem[] = []) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items: items ?? [],
    trip: null,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(historyQuery().queryKey, history);
  queryClient.setQueryData(listsQuery().queryKey, []);
  if (items) queryClient.setQueryData(listQuery("list").queryKey, list);

  let state: AddingState = NOTHING_ADDED;
  let text = "";
  let clock = 0;
  const now = Temporal.Instant.from("2026-11-01T13:00:00Z");
  const listId = () =>
    items ? "list" : (queryClient.getQueryData(listsQuery().queryKey)?.[0]?.id ?? null);
  const adding = () => itemAdding(queryClient, { listId: listId(), viewer: me, now, text });
  const later = (ms = 1_000) => (clock += ms);

  return {
    lists: () => queryClient.getQueryData(listsQuery().queryKey) ?? [],
    rows: () =>
      (queryClient.getQueryData(listQuery(listId() ?? "").queryKey)?.items ?? []).map(
        ({ name, quantity, checked }) => [name, quantity, checked],
      ),
    chips: () => adding().chips.map(({ name, added }) => [name, added]),
    label: () => adding().chipsLabel,
    line: () => adding().line(state)?.text ?? null,
    button: () => adding().button(state),
    said: () => state.said,
    asked: () => state.asked,
    others: (change: (items: ShoppingItem[]) => ShoppingItem[]) =>
      queryClient.setQueryData(listQuery(listId() ?? "").queryKey, (old) =>
        old ? { ...old, items: change(old.items) } : old,
      ),
    text: () => text,
    type(typed: string) {
      state = adding().typing(state);
      text = typed;
    },
    press(after?: number) {
      const submitted = adding().submit(state, later(after));
      ({ state, text } = submitted);
      return submitted.next;
    },
    add(typed: string) {
      this.type(typed);
      return this.press();
    },
    addAnyway(after?: number) {
      state = adding().addAnyway(state, later(after));
    },
    tap(name: string) {
      ({ state, text } = adding().tap(state, name, later()));
    },
    undo() {
      ({ state, text } = adding().undo(state));
    },
  };
}

const tomatoes = () => setup([item("Tomatoes", { quantity: "6" })]);

const bought = (name: string): BoughtItem => ({
  name,
  quantity: null,
  trips: 4,
  firstBoughtAt: "2026-09-29T12:00:00Z",
  lastBoughtAt: "2026-10-20T12:00:00Z",
  listIds: ["list"],
  pairedWith: [],
});

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("adding an item", () => {
  it("adds what's typed, says so, and stays for the next one", () => {
    const sheet = setup([]);
    expect(sheet.line()).toBeNull();
    expect(sheet.button()).toBe("Add item");
    expect(sheet.add("2 milk")).toBe("stay");
    expect(sheet.rows()).toEqual([["milk", "2", false]]);
    expect([sheet.text(), sheet.line(), sheet.button()]).toEqual(["", "milk · 2 added", "Done"]);
    expect(sheet.press()).toBe("close");
  });

  it("asks what to get when nothing is typed", () => {
    expect(setup([]).press()).toBe("say-what");
  });

  it("doesn't take the second tap of a double tap for Done", () => {
    const sheet = setup([]);
    sheet.add("milk");
    expect(sheet.press(200)).toBe("stay");
    expect(sheet.press(600)).toBe("close");
  });

  it("shows how amounts and several at once will be read while you type", () => {
    const sheet = setup([item("Bread"), item("Onions", ticked)]);
    sheet.type("candles");
    expect(sheet.line()).toBeNull();
    sheet.type("2 milk");
    expect(sheet.line()).toBe("Adds milk · 2");
    sheet.type("2 milk, eggs, bread, onions");
    expect(sheet.line()).toBe("Adds 3: milk · 2, eggs, Onions");
    sheet.type("bread, 2 milk");
    expect(sheet.line()).toBe("Adds milk · 2");
  });

  it("says what's on the list already while you type", () => {
    const sheet = setup([item("Oat milk", { quantity: "2" }), item("Milk")]);
    sheet.type("milk");
    expect(sheet.line()).toBe("On the list: Milk and 1 more");
    sheet.type("oat");
    expect(sheet.line()).toBe("On the list: Oat milk · 2");
  });
});

describe("an item that's on the list already", () => {
  it("offers one more, and adds nothing by itself", () => {
    const sheet = tomatoes();
    sheet.add("tomato");
    expect(sheet.rows()).toHaveLength(1);
    expect([sheet.line(), sheet.button()]).toEqual([
      "Already on the list: Tomatoes · 6",
      "Make it 7",
    ]);
    sheet.press(200);
    expect(sheet.rows()).toEqual([["Tomatoes", "6", false]]);
    sheet.press();
    expect(sheet.rows()).toEqual([["Tomatoes", "7", false]]);
    expect(sheet.line()).toBe("Tomatoes · 7");
  });

  it("can have a second row, but not from a double tap", () => {
    const sheet = tomatoes();
    sheet.add("3 tomatoes");
    sheet.addAnyway(200);
    expect(sheet.rows()).toHaveLength(1);
    sheet.addAnyway();
    expect(sheet.rows()).toContainEqual(["tomatoes", "3", false]);
    expect(sheet.rows()).toHaveLength(2);
  });

  it("is done when it has the amount that was typed", () => {
    const sheet = tomatoes();
    sheet.add("6 tomatoes");
    expect(sheet.button()).toBe("Done");
    expect(sheet.press()).toBe("close");
    expect(sheet.rows()).toEqual([["Tomatoes", "6", false]]);
  });

  it("offers to untick one that's been ticked, and says who did", () => {
    const sheet = setup([item("Onions", { quantity: "3", ...ticked })]);
    sheet.add("onions");
    expect([sheet.line(), sheet.button()]).toEqual(["Noor ticked Onions · 3", "Untick it"]);
    sheet.press();
    expect(sheet.rows()).toEqual([["Onions", "3", false]]);
    expect(sheet.line()).toBe("Onions unticked");
  });

  it("drops the question as soon as something else is typed", () => {
    const sheet = tomatoes();
    sheet.add("tomatoes");
    sheet.type("leeks");
    expect([sheet.line(), sheet.button(), sheet.asked()]).toEqual([null, "Add item", ""]);
  });

  it("holds on to the words it asks about until they're settled", () => {
    const sheet = tomatoes();
    sheet.add("8 tomatoes");
    expect([sheet.text(), sheet.asked()]).toEqual(["", "8 tomatoes"]);
    sheet.press();
    expect([sheet.line(), sheet.asked()]).toEqual(["Tomatoes · 8", ""]);
    sheet.undo();
    expect(sheet.text()).toBe("8 tomatoes");
  });
});

describe("several at once", () => {
  it("adds the new ones and says what stays as it is", () => {
    const sheet = setup([item("Tomatoes", { quantity: "6" })]);
    sheet.add("leeks, 8 tomatoes");
    expect(sheet.rows()).toContainEqual(["Tomatoes", "6", false]);
    expect(sheet.rows()).toContainEqual(["leeks", null, false]);
    expect(sheet.line()).toBe("leeks added, Tomatoes still 6");
  });

  it("names every amount that stays, a ticked one's included", () => {
    const sheet = setup([
      item("Tomatoes", { quantity: "6" }),
      item("Onions", { quantity: "3", ...ticked }),
      item("Bread"),
    ]);
    sheet.add("leeks, 8 tomatoes, 5 onions, bread");
    expect(sheet.line()).toBe("2 items added, Tomatoes still 6, Onions still 3, 1 already there");
    expect(sheet.said()).toBe(
      "leeks, Onions · 3 added, Tomatoes still 6, Onions still 3, 1 already there.",
    );
  });

  it("counts them, unticks ticked ones, and takes them all back with one Undo", () => {
    const sheet = setup([item("Onions", ticked)]);
    sheet.add("milk, bread, onions");
    expect(sheet.line()).toBe("3 items added");
    expect(sheet.said()).toBe("milk, bread, Onions added.");
    expect(sheet.rows()).toContainEqual(["Onions", null, false]);
    sheet.undo();
    expect(sheet.rows()).toEqual([["Onions", null, true]]);
    expect(sheet.text()).toBe("milk, bread, onions");
  });

  it("says when there's nothing left to add, and offers Done", () => {
    const sheet = setup([item("Milk"), item("Bread")]);
    sheet.add("milk, bread");
    expect([sheet.line(), sheet.button()]).toEqual(["Both on the list already", "Done"]);
  });
});

describe("Undo", () => {
  it("steps back one add at a time and brings back the words", () => {
    const sheet = setup([]);
    sheet.add("milk");
    sheet.add("2 leeks");
    sheet.undo();
    expect([sheet.text(), sheet.line()]).toEqual(["2 leeks", "milk added"]);
    sheet.undo();
    expect([sheet.text(), sheet.line(), sheet.rows()]).toEqual(["2 leeks", "Adds leeks · 2", []]);
  });

  it("says so when someone changed it since, and leaves it alone", () => {
    const sheet = setup([]);
    sheet.add("milk");
    sheet.others((items) => items.map((one) => ({ ...one, ...ticked })));
    sheet.undo();
    expect([sheet.line(), sheet.text()]).toEqual(["Someone changed it since", ""]);
    expect(sheet.rows()).toEqual([["milk", null, true]]);
  });

  it("puts an amount back", () => {
    const sheet = setup([item("Tomatoes", { quantity: "6" })]);
    sheet.add("tomatoes");
    sheet.press();
    sheet.undo();
    expect(sheet.rows()).toEqual([["Tomatoes", "6", false]]);
  });
});

describe("the chips", () => {
  it("offer what the household buys, and take an add off again with a second tap", () => {
    const sheet = setup([item("Milk")], [bought("Coffee"), bought("Milk")]);
    expect([sheet.label(), sheet.chips()]).toEqual(["Buy again", [["Coffee", false]]]);
    sheet.tap("Coffee");
    expect([sheet.line(), sheet.chips()]).toEqual(["Coffee added", [["Coffee", true]]]);
    sheet.tap("Coffee");
    expect([sheet.line(), sheet.rows()]).toEqual(["Coffee taken off", [["Milk", null, false]]]);
    sheet.undo();
    expect(sheet.rows()).toHaveLength(2);
  });

  it("follow what's typed, take its amount, and take its place", () => {
    const sheet = setup([], [bought("Coffee"), bought("Milk")]);
    sheet.type("2 cof");
    expect([sheet.label(), sheet.chips()]).toEqual(["Bought before", [["Coffee", false]]]);
    sheet.tap("Coffee");
    expect([sheet.text(), sheet.line()]).toEqual(["", "Coffee · 2 added"]);
    sheet.undo();
    expect([sheet.text(), sheet.rows()]).toEqual(["2 cof", []]);
  });

  it("follow what's typed among the common things too", () => {
    const sheet = setup([]);
    sheet.type("3 ban");
    expect(sheet.chips()).toEqual([["Bananas", false]]);
    sheet.tap("Bananas");
    expect(sheet.rows()).toEqual([["Bananas", "3", false]]);
  });

  it("offer common things until something has been bought", () => {
    const sheet = setup([item("Bread")]);
    expect(sheet.label()).toBe("Common items");
    expect(sheet.chips()).toEqual([
      ["Milk", false],
      ["Eggs", false],
      ["Bananas", false],
      ["Coffee", false],
    ]);
  });
});

it("makes the first list for the first item, once", () => {
  const sheet = setup(null);
  sheet.add("milk");
  sheet.add("bread");
  expect(sheet.lists().map(({ name }) => name)).toEqual(["Groceries"]);
  expect(sheet.rows().map(([name]) => name)).toEqual(expect.arrayContaining(["milk", "bread"]));
});

describe("taking back the first item", () => {
  it("removes the list it made", () => {
    const sheet = setup(null);
    sheet.add("milk");
    sheet.add("bread");
    sheet.undo();
    expect(sheet.lists()).toHaveLength(1);
    sheet.undo();
    expect([sheet.lists(), sheet.text()]).toEqual([[], "bread"]);
  });

  it("keeps the list when someone put something else on it", () => {
    const sheet = setup(null);
    sheet.add("milk");
    sheet.others((items) => [...items, item("Eggs")]);
    sheet.undo();
    expect(sheet.lists()).toHaveLength(1);
    expect(sheet.rows()).toEqual([["Eggs", null, false]]);
  });
});
