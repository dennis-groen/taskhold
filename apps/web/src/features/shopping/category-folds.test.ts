import { describe, expect, it } from "vitest";

import type { Category } from "./categories.ts";
import { cardFold, foldCards, tapCard, type CategoryFolds } from "./category-folds.ts";
import type { ShoppingItem } from "./shopping.api.ts";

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

const ticked = (name: string) => item(name, true);

function card(category: Category | null, ...items: ShoppingItem[]) {
  return { category, items };
}

describe("opening a list", () => {
  it("starts with its all-ticked cards folded, even while a tick is settling", () => {
    const folds = foldCards(
      null,
      "weekly",
      [card("Produce", ticked("apples")), card("Bakery", item("bread"), ticked("rolls"))],
      false,
    );
    expect(cardFold(folds, "Produce")).toEqual({ folded: true, canFold: true });
    expect(cardFold(folds, "Bakery")).toEqual({ folded: false, canFold: false });
  });
});

function foldedOf(folds: CategoryFolds, categories: Category[]): Category[] {
  return categories.filter((category) => cardFold(folds, category).folded);
}

describe("which cards count as all ticked", () => {
  it("never folds the headerless card or a card with no items", () => {
    const folds = foldCards(
      null,
      "hardware",
      [card(null, ticked("screws"), ticked("glue")), card("Produce")],
      true,
    );
    expect(cardFold(folds, null)).toEqual({ folded: false, canFold: false });
    expect(cardFold(folds, "Produce")).toEqual({ folded: false, canFold: false });
  });
});

describe("folding as items are ticked", () => {
  it("folds newly all-ticked cards once this device is quiet, but leaves a peeked one open", () => {
    let folds = foldCards(
      null,
      "weekly",
      [
        card("Produce", item("apples")),
        card("Bakery", ticked("bread")),
        card("Meat & Fish", ticked("salmon")),
      ],
      true,
    );
    folds = tapCard(folds, "Bakery");
    const sections = [
      card("Produce", ticked("apples")),
      card("Bakery", ticked("bread")),
      card("Meat & Fish", ticked("salmon")),
    ];
    folds = foldCards(folds, "weekly", sections, false);
    expect(foldedOf(folds, ["Produce", "Bakery", "Meat & Fish"])).toEqual(["Meat & Fish"]);

    folds = foldCards(folds, "weekly", sections, true);
    expect(foldedOf(folds, ["Produce", "Bakery", "Meat & Fish"])).toEqual([
      "Produce",
      "Meat & Fish",
    ]);
    expect(cardFold(folds, "Bakery")).toEqual({ folded: false, canFold: true });
  });

  it("never newly folds a card while this device is mid-tap, even if a housemate finishes another aisle", () => {
    let folds = foldCards(
      null,
      "weekly",
      [
        card("Produce", item("apples")),
        card("Dairy & Eggs", item("milk")),
        card("Meat & Fish", ticked("salmon")),
      ],
      true,
    );
    folds = foldCards(
      folds,
      "weekly",
      [
        card("Produce", ticked("apples")),
        card("Dairy & Eggs", ticked("milk")),
        card("Meat & Fish", ticked("salmon")),
      ],
      false,
    );
    expect(foldedOf(folds, ["Produce", "Dairy & Eggs", "Meat & Fish"])).toEqual(["Meat & Fish"]);
  });

  it("unfolds a card at once when an item in it is unticked or added, even while busy", () => {
    let folds = foldCards(
      null,
      "weekly",
      [
        card("Meat & Fish", ticked("salmon")),
        card("Pantry", ticked("rice")),
        card("Bakery", ticked("bread")),
      ],
      true,
    );
    folds = foldCards(
      folds,
      "weekly",
      [
        card("Meat & Fish", item("salmon")),
        card("Pantry", ticked("rice")),
        card("Bakery", ticked("bread"), item("rolls")),
      ],
      false,
    );
    expect(foldedOf(folds, ["Meat & Fish", "Pantry", "Bakery"])).toEqual(["Pantry"]);
    expect(cardFold(folds, "Meat & Fish")).toEqual({ folded: false, canFold: false });
  });

  it("forgets a peek once the card is no longer all ticked, so it folds again next time", () => {
    let folds = foldCards(null, "weekly", [card("Meat & Fish", ticked("salmon"))], true);
    folds = tapCard(folds, "Meat & Fish");
    folds = foldCards(folds, "weekly", [card("Meat & Fish", item("salmon"))], false);
    folds = foldCards(folds, "weekly", [card("Meat & Fish", ticked("salmon"))], true);
    expect(cardFold(folds, "Meat & Fish")).toEqual({ folded: true, canFold: true });
  });

  it("returns the same folds when nothing changed", () => {
    const sections = [card("Produce", ticked("apples")), card("Bakery", item("bread"))];
    const folds = foldCards(null, "weekly", sections, true);
    expect(foldCards(folds, "weekly", sections, true)).toBe(folds);
    expect(foldCards(folds, "weekly", sections, false)).toBe(folds);
  });
});

describe("switching lists", () => {
  it("starts again from the other list's all-ticked cards, with no peeks carried over", () => {
    let folds = foldCards(
      null,
      "weekly",
      [card("Produce", ticked("apples")), card("Bakery", ticked("bread"))],
      true,
    );
    folds = tapCard(folds, "Produce");
    folds = foldCards(
      folds,
      "party",
      [card("Produce", ticked("limes")), card("Bakery", item("buns"))],
      false,
    );
    expect(cardFold(folds, "Produce")).toEqual({ folded: true, canFold: true });
    expect(cardFold(folds, "Bakery")).toEqual({ folded: false, canFold: false });
  });
});

describe("tapping a card's header", () => {
  const sections = [card("Produce", ticked("apples"), ticked("lemons"))];

  it("opens a folded card for a peek, keeping the fold control, and folds it again on a second tap", () => {
    let folds = foldCards(null, "weekly", sections, true);
    folds = tapCard(folds, "Produce");
    expect(cardFold(folds, "Produce")).toEqual({ folded: false, canFold: true });

    folds = foldCards(folds, "weekly", sections, true);
    expect(cardFold(folds, "Produce")).toEqual({ folded: false, canFold: true });

    folds = tapCard(folds, "Produce");
    expect(cardFold(folds, "Produce")).toEqual({ folded: true, canFold: true });
  });

  it("neither folds nor offers to fold a peeked card once an item in it is unticked", () => {
    let folds = foldCards(null, "weekly", sections, true);
    folds = tapCard(folds, "Produce");
    folds = foldCards(folds, "weekly", [card("Produce", ticked("apples"), item("lemons"))], true);
    expect(cardFold(folds, "Produce")).toEqual({ folded: false, canFold: false });

    folds = tapCard(folds, "Produce");
    expect(cardFold(folds, "Produce")).toEqual({ folded: false, canFold: false });
  });
});
