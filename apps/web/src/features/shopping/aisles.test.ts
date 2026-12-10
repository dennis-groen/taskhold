import { describe, expect, it } from "vitest";

import { aislesFor, inAisles, isUsualOrder, moveAisle, walkingOrder } from "./aisles.ts";
import { CATEGORIES } from "./categories.ts";

describe("which aisle an item goes in", () => {
  it("follows its name until the household moves it", () => {
    const aisles = aislesFor([{ name: "oat milk", aisle: "Pantry" }], null);

    expect(aisles.of("Oat Milks")).toBe("Pantry");
    expect(aisles.of("Milk")).toBe("Dairy & Eggs");
  });

  it("leaves it to the name when the household's aisle is one this version doesn't have", () => {
    // From a newer app, or saved before an aisle was renamed
    const choices = JSON.parse('[{ "name": "milk", "aisle": "Deli" }]') as {
      name: string;
      aisle: "Pantry";
    }[];

    expect(aislesFor(choices, ["Bakery"]).of("Milk")).toBe("Dairy & Eggs");
  });
});

describe("a list's walking order", () => {
  it("is the usual one when the list has none", () => {
    expect(walkingOrder(null)).toEqual(CATEGORIES);
    expect(walkingOrder(undefined)).toEqual(CATEGORIES);
  });

  it("puts aisles it leaves out back after the one before them in the usual order", () => {
    const order = walkingOrder(["Frozen", "Produce", "Bakery"]);

    expect(order).toHaveLength(CATEGORIES.length);
    expect(order.slice(0, 5)).toEqual([
      "Frozen",
      "Snacks & Sweets",
      "Drinks",
      "Household",
      "Personal care",
    ]);
    expect(order.slice(5)).toEqual([
      "Other",
      "Produce",
      "Bakery",
      "Meat & Fish",
      "Dairy & Eggs",
      "Pantry",
    ]);
  });

  it("knows the usual order when it sees it", () => {
    expect(isUsualOrder(CATEGORIES)).toBe(true);
    expect(isUsualOrder(moveAisle(CATEGORIES, "Bakery", -1))).toBe(false);
  });
});

describe("moving an aisle", () => {
  it("swaps it with its neighbour", () => {
    expect(moveAisle(CATEGORIES, "Bakery", -1).slice(0, 2)).toEqual(["Bakery", "Produce"]);
    expect(moveAisle(CATEGORIES, "Bakery", 1).slice(1, 3)).toEqual(["Meat & Fish", "Bakery"]);
  });

  it("goes first in one step", () => {
    expect(moveAisle(CATEGORIES, "Drinks", "top").slice(0, 3)).toEqual([
      "Drinks",
      "Produce",
      "Bakery",
    ]);
    expect(moveAisle(CATEGORIES, "Produce", "top")).toBe(CATEGORIES);
  });

  it("stays put at either end", () => {
    expect(moveAisle(CATEGORIES, "Produce", -1)).toBe(CATEGORIES);
    expect(moveAisle(CATEGORIES, "Other", 1)).toBe(CATEGORIES);
  });
});

describe("grouping by aisle", () => {
  it("walks the list's order and leaves out empty aisles", () => {
    const aisles = aislesFor([], ["Drinks", "Produce"]);
    const grouped = inAisles(["Bananas", "Cola", "Apples"], (name) => name, aisles);

    expect(grouped).toEqual([
      { category: "Drinks", items: ["Cola"] },
      { category: "Produce", items: ["Bananas", "Apples"] },
    ]);
  });
});
