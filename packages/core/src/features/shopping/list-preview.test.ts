import { describe, expect, it } from "vitest";

import { USUAL_AISLES } from "./aisles.ts";
import { listContents, listPreview, nextToShop } from "./list-preview.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

const noor = { id: "noor", name: "Noor Haddad" };

function item(name: string, checked = false): ShoppingItem {
  return {
    id: name,
    name,
    quantity: null,
    checked,
    addedBy: null,
    checkedBy: null,
    checkedAt: checked ? "2026-11-01T13:00:00Z" : null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
  };
}

function list(items: ShoppingItem[], trip: ShoppingList["trip"] = null): ShoppingList {
  return { id: "list", name: "Groceries", items, trip, aisleOrder: null, sortByAisle: null };
}

describe("a list's preview on the overview", () => {
  it("names what's to get in the list's own aisle order, leaving out what's ticked", () => {
    const shown = listPreview(
      list([item("Milk"), item("Bananas"), item("Apples", true), item("Avocados")]),
      USUAL_AISLES,
      "sam",
    );
    expect(shown).toEqual({ next: ["Avocados", "Bananas", "Milk"], more: 0, trip: null });
  });

  it("stops after six names and counts the rest", () => {
    const names = ["a", "b", "c", "d", "e", "f", "g", "h"].map((name) => item(name));
    const shown = listPreview(list(names), { ...USUAL_AISLES, sorted: false }, "sam");
    expect(shown.next).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(shown.more).toBe(2);
  });

  it("says who's out shopping for it", () => {
    const startedAt = "2026-11-01T12:00:00Z";
    const shoppers = [{ ...noor, joinedAt: startedAt }];
    const trip = { id: "trip", shopper: noor, startedAt, shoppers };
    expect(listPreview(list([], trip), USUAL_AISLES, "sam").trip).toBe("Noor is out shopping");
    expect(listPreview(list([], trip), USUAL_AISLES, "noor").trip).toBe("You're out shopping");
  });
});

const counts = (itemCount: number, openCount: number) => ({ itemCount, openCount });
const preview = (next: string[], more = 0) => ({ next, more, trip: null });

describe("what's on a list, in a line", () => {
  it.each([
    ["an empty list", counts(0, 0), undefined, "Nothing on it yet"],
    ["a list that's all ticked", counts(3, 0), preview([]), "All in the cart"],
    ["a list that hasn't loaded", counts(1, 1), undefined, "1 item"],
    ["a longer one that hasn't loaded", counts(4, 2), undefined, "4 items"],
    ["a loaded list", counts(2, 2), preview(["Milk", "Eggs"]), "Milk, Eggs"],
    ["more than fits", counts(9, 8), preview(["Milk", "Eggs"], 6), "Milk, Eggs and 6 more"],
  ])("says %s", (_case, summed, loaded, line) => {
    expect(listContents(summed, loaded)).toBe(line);
  });
});

const summary = (id: string, openCount: number) => ({ id, name: id, itemCount: 5, openCount });

describe("the next list to shop for", () => {
  it("is the first other one with something to get", () => {
    const lists = [
      summary("done", 2),
      summary("empty", 0),
      summary("chemist", 3),
      summary("diy", 1),
    ];
    expect(nextToShop(lists, "done")?.id).toBe("chemist");
    expect(nextToShop([summary("done", 2), summary("empty", 0)], "done")).toBeNull();
  });
});
