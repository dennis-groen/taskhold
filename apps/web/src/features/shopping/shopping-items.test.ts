import { describe, expect, it } from "vitest";

import { USUAL_AISLES } from "./aisles.ts";
import { byCategory, groupItems, namesOf } from "./shopping-items.ts";
import type { ShoppingItem } from "./shopping.api.ts";

function item(id: string, createdAt: string, checkedAt: string | null = null): ShoppingItem {
  return {
    id,
    name: id,
    quantity: null,
    checked: checkedAt !== null,
    addedBy: null,
    checkedBy: null,
    checkedAt,
    createdAt,
    photoId: null,
  };
}

describe("grouping shopping items", () => {
  it("puts what's left A to Z and the cart latest first, comparing times rather than text", () => {
    // "…13:00:00Z" sorts after "…13:00:00.5Z" as text, but is earlier
    const { open, checked } = groupItems([
      item("milk", "2026-11-01T13:00:00Z"),
      item("Bread", "2026-11-01T13:00:00.5Z"),
      item("eggs", "2026-11-01T12:00:00Z"),
      item("checked-first", "2026-11-01T12:00:00Z", "2026-11-01T13:00:00.25Z"),
      item("checked-last", "2026-11-01T12:00:00Z", "2026-11-01T13:00:01Z"),
    ]);
    expect(open.map((entry) => entry.id)).toEqual(["Bread", "eggs", "milk"]);
    expect(checked.map((entry) => entry.id)).toEqual(["checked-last", "checked-first"]);
  });

  it("keeps items ticked off just now in their place among the open ones", () => {
    const { open, checked } = groupItems(
      [
        item("bread", "2026-11-01T13:00:00Z"),
        item("milk", "2026-11-01T13:00:01Z", "2026-11-01T13:05:00Z"),
        item("eggs", "2026-11-01T13:00:02Z"),
        item("apples", "2026-11-01T12:00:00Z", "2026-11-01T13:04:00Z"),
      ],
      new Set(["milk"]),
    );
    expect(open.map((entry) => entry.id)).toEqual(["bread", "eggs", "milk"]);
    expect(checked.map((entry) => entry.id)).toEqual(["apples"]);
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

function named(...names: string[]): ShoppingItem[] {
  return names.map((name) => ({ ...item(name, "2026-11-01T12:00:00Z"), name }));
}

describe("aisle cards", () => {
  it("sort a list with aisles into them, in walking order", () => {
    const sections = byCategory(named("Milk", "Apples", "Outlet cover"));
    expect(sections?.map((section) => section.category)).toEqual([
      "Produce",
      "Dairy & Eggs",
      "Other",
    ]);
  });

  it("aren't there on a plain list, which shows one card", () => {
    expect(byCategory(named("Milk", "Apples"), { ...USUAL_AISLES, sorted: false })).toBeNull();
    expect(byCategory([])).toBeNull();
  });
});
