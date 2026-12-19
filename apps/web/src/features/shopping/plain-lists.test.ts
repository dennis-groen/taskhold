import { describe, expect, it } from "vitest";

import { aislesFor } from "./aisles.ts";
import { categorize } from "./categories.ts";
import { addHint, aisleChoiceFor, sortsIntoAisles } from "./plain-lists.ts";

const named = (...names: string[]) => names.map((name) => ({ name }));
const guess = (...names: string[]) => sortsIntoAisles(named(...names), categorize, null);

describe("whether a list sorts into aisles", () => {
  it("sorts groceries, household things among them", () => {
    expect(guess("Oat milk", "Bananas", "Sourdough", "Toilet paper", "Coffee")).toBe(true);
    expect(guess("Sausages", "Burger buns", "Beer", "Cucumber", "Feta", "Crisps")).toBe(true);
    expect(guess("Milk", "Bread", "Bin bags", "Washing-up liquid")).toBe(true);
  });

  it("leaves a DIY list plain, though light bulbs and batteries are sold at the supermarket too", () => {
    expect(guess("Outlet cover", "Light bulb", "Battery", "Wall plugs")).toBe(false);
    expect(guess("Light bulbs", "Picture hooks", "Bin bags")).toBe(false);
  });

  it("leaves a chemist's run plain, all of it personal care", () => {
    expect(guess("Sunscreen", "Plasters", "Deodorant")).toBe(false);
  });

  it("leaves a list of things the word list doesn't know plain", () => {
    expect(guess("Lego set", "Scarf", "Book voucher")).toBe(false);
  });

  it("keeps aisles on a tie, as every list had them before", () => {
    expect(guess("Milk", "Bread", "Weetabix", "Hobnobs")).toBe(true);
    expect(guess("Milk", "Bread", "Light bulb", "Outlet cover", "Wall plugs", "Card")).toBe(false);
  });

  it("needs two food items: one would be a heading over a single row", () => {
    expect(guess()).toBe(false);
    expect(guess("Milk")).toBe(false);
    expect(guess("Milk", "Bin bags", "Kitchen roll")).toBe(false);
    expect(guess("Milk", "Eggs")).toBe(true);
  });

  it("counts ticked items as well, so ticking in the shop never changes the list's shape", () => {
    const items = [
      { name: "Milk", checked: true },
      { name: "Bread", checked: true },
      { name: "Outlet cover", checked: false },
    ];
    expect(sortsIntoAisles(items, categorize, null)).toBe(true);
  });

  it("counts an item where the household moved it", () => {
    const moved = aislesFor([{ name: "weetabix", aisle: "Pantry" }], null);
    const items = named("Milk", "Weetabix", "Quavers", "Hobnobs");
    expect(sortsIntoAisles(items, categorize, null)).toBe(false);
    expect(sortsIntoAisles(items, moved.of, null)).toBe(true);
  });

  it("follows the household's choice for the list over the items", () => {
    expect(sortsIntoAisles(named("Outlet cover", "Wall plugs"), categorize, true)).toBe(true);
    expect(sortsIntoAisles(named("Milk", "Bread", "Eggs"), categorize, false)).toBe(false);
  });

  it("reads a list cached by an older app, without a choice, by its items", () => {
    expect(sortsIntoAisles(named("Milk", "Bread"), categorize, undefined)).toBe(true);
  });
});

describe("what switching a list stores", () => {
  it("stores the choice when it goes against the items", () => {
    expect(aisleChoiceFor(true, named("Outlet cover", "Wall plugs"), categorize)).toBe(true);
    expect(aisleChoiceFor(false, named("Milk", "Bread"), categorize)).toBe(false);
  });

  it("stores nothing when the items say the same, so the list follows them again", () => {
    expect(aisleChoiceFor(false, named("Outlet cover", "Wall plugs"), categorize)).toBeNull();
    expect(aisleChoiceFor(true, named("Milk", "Bread"), categorize)).toBeNull();
  });
});

function item(name: string, quantity: string | null, createdAt: string) {
  return { name, quantity, createdAt };
}

describe("the add field's hint", () => {
  it("keeps the grocery example on a list with aisles", () => {
    expect(addHint("Groceries", [], true)).toBe('Add to Groceries, e.g. "2 milk"');
  });

  it("takes a plain list's newest item with an amount, as quick add reads it", () => {
    const items = [
      item("Light bulbs", "4", "2026-12-01T10:00:00Z"),
      item("AA batteries", "2", "2026-12-01T11:00:00Z"),
      item("Outlet cover", null, "2026-12-01T12:00:00Z"),
    ];
    expect(addHint("Hardware store", items, false)).toBe(
      'Add to Hardware store, e.g. "2 AA batteries"',
    );
    expect(addHint("Hardware store", items.slice(0, 1), false)).toBe(
      'Add to Hardware store, e.g. "4 light bulbs"',
    );
  });

  it("gives no example rather than one quick add would read differently", () => {
    const odd = [item("Wrapping paper", "a big roll", "2026-12-01T10:00:00Z")];
    expect(addHint("Presents", odd, false)).toBe("Add to Presents");
    expect(addHint("Presents", [item("Scarf", null, "2026-12-01T10:00:00Z")], false)).toBe(
      "Add to Presents",
    );
    expect(addHint("Presents", [], false)).toBe("Add to Presents");
  });
});
