import { describe, expect, it } from "vitest";

import { itemsAfter, summaryAfter, type ItemMove } from "./list-items.ts";
import type { ShoppingList, ShoppingListSummary } from "./shopping.api.ts";

const me = { id: "me", name: "Me" };
const sam = { id: "sam", name: "Sam" };
const at = "2026-11-02T09:15:00Z";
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
const summary: ShoppingListSummary = { id: "list", name: "Groceries", itemCount: 2, openCount: 1 };
const eggs = { id: "eggs", name: "Eggs", quantity: null, by: sam };

describe("itemsAfter", () => {
  it.each<[string, ItemMove, ShoppingList["items"]]>([
    [
      "puts a new item first, waiting, with no tick or photo, added by whoever added it",
      { kind: "add", item: eggs, at },
      [
        {
          id: "eggs",
          name: "Eggs",
          quantity: null,
          checked: false,
          addedBy: sam,
          checkedBy: null,
          checkedAt: null,
          createdAt: at,
          photoId: null,
        },
        milk,
        bread,
      ],
    ],
    [
      "ticks an item with who ticked it and when",
      { kind: "tick", itemId: "bread", checked: true, by: sam, at },
      [milk, { ...bread, checked: true, checkedBy: sam, checkedAt: at }],
    ],
    [
      "unticks an item and forgets who ticked it and when",
      { kind: "tick", itemId: "milk", checked: false, by: sam, at },
      [{ ...milk, checked: false, checkedBy: null, checkedAt: null }, bread],
    ],
    [
      "leaves the list alone when the ticked item isn't on it",
      { kind: "tick", itemId: "gone", checked: true, by: sam, at },
      [milk, bread],
    ],
    [
      "changes only the fields an edit names",
      { kind: "edit", itemId: "bread", changes: { name: "Rye bread" } },
      [milk, { ...bread, name: "Rye bread" }],
    ],
    [
      "leaves the list alone when the edited item isn't on it",
      { kind: "edit", itemId: "gone", changes: { name: "Rye bread" } },
      [milk, bread],
    ],
    ["takes a removed item off", { kind: "remove", itemId: "milk" }, [bread]],
    [
      "leaves the list alone when the removed item isn't on it",
      { kind: "remove", itemId: "gone" },
      [milk, bread],
    ],
    [
      "takes every ticked item off when ticked items are cleared",
      { kind: "clear-ticked" },
      [bread],
    ],
    [
      "puts restored items back first, in their order",
      {
        kind: "restore",
        items: [
          { ...milk, id: "oats" },
          { ...bread, id: "jam" },
        ],
      },
      [{ ...milk, id: "oats" }, { ...bread, id: "jam" }, milk, bread],
    ],
    [
      "gives an item a photo",
      { kind: "photo", itemId: "bread", photoId: "cover" },
      [milk, { ...bread, photoId: "cover" }],
    ],
    [
      "takes an item's photo away",
      { kind: "photo", itemId: "bread", photoId: null },
      [milk, bread],
    ],
    [
      "leaves the list alone when the item given a photo isn't on it",
      { kind: "photo", itemId: "gone", photoId: "cover" },
      [milk, bread],
    ],
  ])("%s", (_rule, move, items) => {
    expect(itemsAfter(list, move)).toEqual({ ...list, items });
  });
});

describe("summaryAfter", () => {
  const counts = (itemCount: number, openCount: number) => ({ ...summary, itemCount, openCount });
  const add: ItemMove = { kind: "add", item: eggs, at };
  const tick: ItemMove = { kind: "tick", itemId: "bread", checked: true, by: me, at };
  const untick: ItemMove = { kind: "tick", itemId: "milk", checked: false, by: me, at };
  const removeOpen: ItemMove = { kind: "remove", itemId: "bread" };
  const removeTicked: ItemMove = { kind: "remove", itemId: "milk" };
  const clear: ItemMove = { kind: "clear-ticked" };
  const restore: ItemMove = { kind: "restore", items: [{ ...bread, id: "jam" }] };
  const edit: ItemMove = { kind: "edit", itemId: "bread", changes: { quantity: "3" } };
  const photo: ItemMove = { kind: "photo", itemId: "bread", photoId: "cover" };

  it.each<[string, ItemMove, ShoppingListSummary]>([
    ["add", add, counts(3, 2)],
    ["tick", tick, counts(2, 0)],
    ["untick", untick, counts(2, 2)],
    ["remove an open item", removeOpen, counts(1, 0)],
    ["remove a ticked item", removeTicked, counts(1, 1)],
    ["clear ticked", clear, counts(1, 1)],
    ["restore", restore, counts(3, 2)],
    ["edit", edit, counts(2, 1)],
    ["photo", photo, counts(2, 1)],
  ])("recounts after %s from the list when it's cached", (_move, move, expected) => {
    const before = list;
    const after = itemsAfter(list, move);
    expect(summaryAfter(summary, move, { before, after })).toEqual(expected);
  });

  it.each<[string, ItemMove, { before?: ShoppingList }, ShoppingListSummary]>([
    ["counts an add as one more item, still to get", add, {}, counts(3, 2)],
    ["leaves the counts alone for a tick", tick, {}, summary],
    ["leaves the counts alone for an untick", untick, {}, summary],
    ["leaves the counts alone for a restore", restore, {}, summary],
    ["leaves the counts alone for an edit", edit, {}, summary],
    ["leaves the counts alone for a photo", photo, {}, summary],
    ["counts a remove as one fewer item, still to get", removeTicked, {}, counts(1, 0)],
    [
      "counts a remove of a ticked item it knew of as a ticked one",
      removeTicked,
      { before: list },
      counts(1, 1),
    ],
    [
      "counts a remove of an open item it knew of as an open one",
      removeOpen,
      { before: list },
      counts(1, 0),
    ],
    ["leaves the counts alone for clearing ticked items", clear, {}, summary],
    ["counts the ticked items it knew of off a clear", clear, { before: list }, counts(1, 1)],
  ])("without the list after the move, %s", (_rule, move, lists, expected) => {
    expect(summaryAfter(summary, move, lists)).toEqual(expected);
  });

  it("never counts below nothing", () => {
    expect(summaryAfter(counts(0, 0), removeOpen, {})).toEqual(counts(0, 0));
  });
});
