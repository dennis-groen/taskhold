import { describe, expect, it } from "vitest";

import { listNamed, listOffer, readTyped } from "./dock-typing.ts";
import type { ShoppingItem } from "./shopping.api.ts";

function waiting(name: string): ShoppingItem {
  return {
    id: name,
    name,
    quantity: null,
    checked: false,
    addedBy: null,
    checkedBy: null,
    checkedAt: null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
  };
}

const lists = [{ name: "Groceries" }, { name: "Café run" }];

describe("reading what's typed in the dock", () => {
  it("says what matches on the list, and counts the rest", () => {
    const items = ["Milk", "Milk chocolate", "Oat milk", "Rice milk", "Eggs"].map(waiting);
    const typed = readTyped("mil", items);
    expect(typed.onList.map((item) => item.name)).toEqual(["Milk", "Milk chocolate", "Oat milk"]);
    expect(typed.moreOnList).toBe(1);
    expect(typed.same).toBe(false);
    expect(readTyped("2 milks", items).same).toBe(true);
  });

  it("matches the start of a word, ignoring case and what's ticked, and never on one letter", () => {
    const items = [
      waiting("Oat milk"),
      waiting("Milk chocolate"),
      waiting("Buttermilk"),
      { ...waiting("Milkshake"), checked: true },
    ];
    const names = (text: string) => readTyped(text, items).onList.map((item) => item.name);
    expect(names("MIL")).toEqual(["Milk chocolate", "Oat milk"]);
    expect(names("m")).toEqual([]);
  });

  it("reads several items at once, with their amounts", () => {
    const typed = readTyped("milk, 6 eggs", []);
    expect(typed.entry).toBeNull();
    expect(typed.several).toEqual([
      { name: "milk", quantity: null },
      { name: "eggs", quantity: "6" },
    ]);
  });

  it("reads nothing from nothing", () => {
    expect(readTyped("  ", [])).toMatchObject({ lines: [], entry: null, several: [], same: false });
  });
});

const offer = (typed: string) => listOffer(readTyped(typed, []), lists);

describe("a list's name typed on the overview", () => {
  it("offers to open the list that has it already, whatever the case and accents", () => {
    expect(offer("groceries")).toEqual({ kind: "open", list: lists[0] });
    expect(listNamed(lists, " cafe  RUN ")).toBe(lists[1]);
  });

  it("offers to make a list of any other name", () => {
    expect(offer("Party")).toEqual({ kind: "make", name: "Party" });
  });

  it("offers none for something that can only be an item", () => {
    expect(offer("2 milk")).toBeNull();
    expect(offer("milk, eggs")).toBeNull();
    expect(offer("")).toBeNull();
  });
});
