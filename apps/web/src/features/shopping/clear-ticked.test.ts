// What clearing a list's ticked items does, as the screen says and shows it: the hint under the
// button, whether it's Done shopping, the toast, and the trip afterwards. Which outcome it is, is
// trip-leaving.ts's (the API's) rule, tested there.
import { describe, expect, it } from "vitest";

import type { ShoppingItem, ShoppingList, ShoppingTrip } from "./shopping.api.ts";
import { clearTicked, tripAfterClear } from "./clear-ticked.ts";

const sam = { id: "sam", name: "Sam Shopper" };
const kim = { id: "kim", name: "Kim Jansen" };
const noor = { id: "noor", name: "Noor" };
type Person = typeof sam;

const startedAt = "2026-11-01T12:00:00Z";
const out = (person: Person, joinedAt = startedAt) => ({ ...person, joinedAt });

/** A trip these people are on, as the API sends it to the first of them */
function tripBy(shopper: Person, ...others: Person[]): ShoppingTrip {
  return {
    id: `trip-${shopper.id}`,
    shopper,
    startedAt,
    shoppers: [shopper, ...others].map((person) => out(person)),
  };
}

function item(name: string, checked: boolean): ShoppingItem {
  return {
    id: name.toLowerCase(),
    name,
    quantity: null,
    checked,
    addedBy: null,
    checkedBy: null,
    checkedAt: checked ? "2026-11-01T12:30:00Z" : null,
    createdAt: "2026-11-01T11:00:00Z",
    photoId: null,
  };
}

const milk = item("Milk", true);
const eggs = item("Eggs", true);
const bread = item("Bread", false);

function list(items: ShoppingItem[], trip: ShoppingTrip | null = null): ShoppingList {
  return { id: "list", name: "Groceries", items, trip, aisleOrder: null, sortByAisle: null };
}

describe("clearTicked", () => {
  it("clears for everyone, and leaves the trip alone, from someone at home", () => {
    const clear = clearTicked(list([milk, eggs, bread], tripBy(kim)), sam.id);
    expect(clear).toMatchObject({
      ticked: [milk, eggs],
      outcome: "not-on-trip",
      others: [out(kim)],
      hint: "Clears them for everyone",
      finishesTrip: false,
      message: "Cleared 2 ticked items",
    });
    expect(clearTicked(list([milk, bread]), sam.id)).toMatchObject({
      outcome: "not-on-trip",
      hint: "Clears them for everyone",
      message: "Cleared 1 ticked item",
    });
  });

  it("ends the trip of the last one on it, partway through", () => {
    expect(clearTicked(list([milk, bread], tripBy(sam)), sam.id)).toMatchObject({
      outcome: "ended",
      others: [],
      hint: "Clears them for everyone and ends your trip",
      finishesTrip: false,
      message: "Cleared 1 ticked item · trip ended",
    });
  });

  it("is Done shopping with nothing left to get", () => {
    expect(clearTicked(list([milk, eggs], tripBy(sam)), sam.id)).toMatchObject({
      outcome: "finished",
      hint: "Clears them for everyone and ends your trip",
      finishesTrip: true,
      message: "Done shopping · cleared 2 ticked items",
    });
    expect(clearTicked(list([milk], tripBy(sam, kim)), sam.id)).toMatchObject({
      outcome: "finished",
      others: [out(kim)],
      hint: "Clears them for everyone and ends the trip for you both",
      finishesTrip: true,
      message: "Done shopping · cleared 1 ticked item",
    });
    expect(clearTicked(list([milk], tripBy(sam, kim, noor)), sam.id).hint).toBe(
      "Clears them for everyone and ends the trip for all of you",
    );
  });

  it("takes only the viewer off with things to get and others out, and says who's still out", () => {
    expect(clearTicked(list([milk, eggs, bread], tripBy(sam, kim)), sam.id)).toMatchObject({
      outcome: "left",
      others: [out(kim)],
      hint: "Clears them for everyone and takes you off the trip. Kim's still out",
      finishesTrip: false,
      message: "Cleared 2 ticked items · Kim's still out",
    });
    expect(clearTicked(list([milk, bread], tripBy(sam, kim, noor)), sam.id)).toMatchObject({
      hint: "Clears them for everyone and takes you off the trip. Kim and Noor are still out",
      message: "Cleared 1 ticked item · Kim and Noor are still out",
    });
  });
});

describe("tripAfterClear", () => {
  const ticked = { checked: true };
  const waiting = { checked: false };
  const both = tripBy(sam, kim);

  it("ends the trip for everyone only when everything is ticked", () => {
    expect(
      tripAfterClear({ trip: both, items: [ticked, ticked] }, { shopperId: "sam" }),
    ).toBeNull();
    expect(
      tripAfterClear({ trip: both, items: [ticked, waiting] }, { shopperId: "sam" }),
    ).toMatchObject({ shopper: kim, shoppers: [out(kim)] });
  });

  it("ends the trip of the last one on it", () => {
    expect(
      tripAfterClear({ trip: tripBy(sam), items: [ticked, waiting] }, { shopperId: "sam" }),
    ).toBeNull();
  });

  it("ends a trip saved before several people could be out, for its one shopper", () => {
    const { shoppers: _shoppers, ...saved } = tripBy(sam);
    expect(
      tripAfterClear({ trip: saved, items: [ticked, waiting] }, { shopperId: "sam" }),
    ).toBeNull();
  });

  it("ends nothing when someone at home clears", () => {
    expect(tripAfterClear({ trip: both, items: [ticked] }, { shopperId: "noor" })).toEqual(both);
    expect(tripAfterClear({ trip: null, items: [ticked] }, { shopperId: "noor" })).toBeNull();
  });

  it("leaves the trip as it is for a clear meant for an earlier stay", () => {
    // Sam cleared on an earlier stay, offline, and has joined again since
    const rejoined = { ...both, shoppers: [out(kim), out(sam, "2026-11-01T12:40:00Z")] };
    const late = { shopperId: "sam", joinedAt: startedAt };
    expect(tripAfterClear({ trip: rejoined, items: [ticked, waiting] }, late)).toEqual(rejoined);
    expect(
      tripAfterClear(
        { trip: rejoined, items: [ticked, waiting] },
        { shopperId: "sam", joinedAt: "2026-11-01T12:40:00Z" },
      ),
    ).toMatchObject({ shoppers: [out(kim)] });
  });
});
