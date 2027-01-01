import { describe, expect, it } from "vitest";

import { namesOf, tickedByline } from "./shopping-items.ts";

describe("namesOf", () => {
  it("names up to three, then counts the rest", () => {
    expect(namesOf(["Bananas", "Lemons"])).toBe("Bananas, Lemons");
    expect(namesOf(["Bananas", "Lemons", "Oat milk", "Eggs", "Rice"])).toBe(
      "Bananas, Lemons, Oat milk and 2 more",
    );
  });
});

describe("who ticked an item, in words", () => {
  const sam = { id: "sam", name: "Sam de Wit" };
  const noor = { id: "noor", name: "Noor Haddad" };

  it.each([
    ["nobody", { checked: false, checkedBy: null }, false, null],
    ["someone who has left", { checked: true, checkedBy: null }, false, null],
    ["yourself", { checked: true, checkedBy: sam }, false, "Ticked by you"],
    ["a housemate", { checked: true, checkedBy: noor }, false, "Ticked by Noor"],
    ["yourself, offline", { checked: true, checkedBy: sam }, true, "Ticked by you, not synced yet"],
  ])("names %s", (_who, item, unsynced, words) => {
    expect(tickedByline(item, "sam", { unsynced })).toBe(words);
  });
});
