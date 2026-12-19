import { describe, expect, it } from "vitest";

import { aislesFor } from "./aisles.ts";
import { categorize } from "./categories.ts";
import { addHint, aisleChoiceFor, sortsIntoAisles } from "./plain-lists.ts";

const named = (...names: string[]) => ({ items: names.map((name) => ({ name })) });
const guess = (...names: string[]) => sortsIntoAisles(named(...names), categorize);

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
    expect(guess("Milk", "Bread", "Weetabix", "Hobnobs", "Lurpak", "Yorkshire Tea")).toBe(true);
    expect(guess("Milk", "Bread", "Light bulb", "Outlet cover", "Wall plugs", "Card")).toBe(false);
  });

  it("needs two food items: one would be a heading over a single row", () => {
    expect(guess()).toBe(false);
    expect(guess("Milk")).toBe(false);
    expect(guess("Milk", "Bin bags", "Kitchen roll")).toBe(false);
    expect(guess("Milk", "Eggs")).toBe(true);
  });

  it("sorts a list whose aisles someone put in their shop's order", () => {
    const list = { ...named("Outlet cover", "Wall plugs"), aisleOrder: ["Household"] };
    expect(sortsIntoAisles(list, categorize)).toBe(true);
    expect(sortsIntoAisles({ ...list, aisleOrder: null }, categorize)).toBe(false);
  });

  it("counts ticked items as well, so ticking in the shop never changes the list's shape", () => {
    const items = [
      { name: "Milk", checked: true },
      { name: "Bread", checked: true },
      { name: "Outlet cover", checked: false },
    ];
    expect(sortsIntoAisles({ items }, categorize)).toBe(true);
  });

  it("counts an item where the household moved it", () => {
    const moved = aislesFor([{ name: "weetabix", aisle: "Pantry" }], null);
    const list = named("Milk", "Weetabix", "Quavers");
    expect(sortsIntoAisles(list, categorize)).toBe(false);
    expect(sortsIntoAisles(list, moved.of)).toBe(true);
  });

  it("keeps the shape it had while someone is out shopping, whatever a housemate adds", () => {
    const trip = { id: "trip-hold" };
    const before = { ...named("Outlet cover", "Wall plugs", "Picture hooks"), trip };
    expect(sortsIntoAisles(before, categorize)).toBe(false);
    const after = {
      ...named("Outlet cover", "Wall plugs", "Picture hooks", "Milk", "Eggs", "Bread"),
      trip,
    };
    expect(sortsIntoAisles(after, categorize)).toBe(false);
    // Once the trip is over, the items decide again
    expect(sortsIntoAisles({ ...after, trip: null }, categorize)).toBe(true);
  });

  it("follows the household's choice for the list over the items, during a trip too", () => {
    const diy = named("Outlet cover", "Wall plugs");
    expect(sortsIntoAisles({ ...diy, sortByAisle: true }, categorize)).toBe(true);
    const groceries = { ...named("Milk", "Bread", "Eggs"), trip: { id: "trip-choice" } };
    expect(sortsIntoAisles(groceries, categorize)).toBe(true);
    expect(sortsIntoAisles({ ...groceries, sortByAisle: false }, categorize)).toBe(false);
  });

  it("reads a list cached by an older app, without a choice, by its items", () => {
    expect(sortsIntoAisles(named("Milk", "Bread"), categorize)).toBe(true);
  });
});

describe("what switching a list stores", () => {
  it("stores the choice when it goes against the items", () => {
    expect(aisleChoiceFor(true, named("Outlet cover", "Wall plugs"), categorize)).toBe(true);
    expect(aisleChoiceFor(false, named("Milk", "Bread"), categorize)).toBe(false);
  });

  it("stores nothing when the items say the same, so the list follows them again", () => {
    const diy = { ...named("Outlet cover", "Wall plugs"), sortByAisle: true };
    expect(aisleChoiceFor(false, diy, categorize)).toBeNull();
    expect(aisleChoiceFor(true, named("Milk", "Bread"), categorize)).toBeNull();
  });
});

describe("switching during a trip", () => {
  it("keeps a choice against the items, though it matches the shape held for the trip", () => {
    const trip = { id: "trip-switch" };
    // Held as aisles when the trip started; the items now say plain
    expect(sortsIntoAisles({ ...named("Milk", "Bread"), trip }, categorize)).toBe(true);
    const now = { ...named("Milk", "Bread", "Outlet cover", "Wall plugs", "Card"), trip };
    expect(aisleChoiceFor(true, now, categorize)).toBe(true);
    expect(aisleChoiceFor(false, now, categorize)).toBe(false);
  });

  it("stores nothing once the held shape and the items agree with the choice", () => {
    const trip = { id: "trip-agree" };
    const list = { ...named("Outlet cover", "Wall plugs"), trip };
    expect(aisleChoiceFor(false, list, categorize)).toBeNull();
  });

  it("doesn't start holding when someone switches before the moved items are here", () => {
    const trip = { id: "trip-early-switch" };
    const list = { ...named("Outlet cover", "Wall plugs"), trip };
    expect(aisleChoiceFor(true, list, categorize, { hold: false })).toBe(true);
    // The first guess held is the one made with the moved items
    const moved = aislesFor(
      [
        { name: "outlet cover", aisle: "Pantry" },
        { name: "wall plug", aisle: "Pantry" },
      ],
      null,
    );
    expect(sortsIntoAisles(list, moved.of)).toBe(true);
  });

  it("isn't held before the household's moved items are on the device", () => {
    const trip = { id: "trip-cold" };
    const list = { ...named("Weetabix", "Lurpak"), trip };
    expect(sortsIntoAisles(list, categorize, { hold: false })).toBe(false);
    const moved = aislesFor(
      [
        { name: "weetabix", aisle: "Pantry" },
        { name: "lurpak", aisle: "Dairy & Eggs" },
      ],
      null,
    );
    expect(sortsIntoAisles(list, moved.of)).toBe(true);
  });
});

describe("the add field's hint", () => {
  it("keeps the grocery example on a list with aisles", () => {
    expect(addHint("Groceries", 12, true)).toBe('Add to Groceries, e.g. "2 milk"');
  });

  it("shows the example on an empty list, where people learn quick add", () => {
    expect(addHint("Weekend", 0, false)).toBe('Add to Weekend, e.g. "2 milk"');
  });

  it("says only where things go on a plain list", () => {
    expect(addHint("Hardware store", 6, false)).toBe("Add to Hardware store");
  });
});
