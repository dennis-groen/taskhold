// Whether a shopping list sorts its items into supermarket aisles, or is a plain list: one card,
// A to Z (docs/proposals/plain-lists.md). The app guesses from the items, and the household can
// say otherwise per list (`sortByAisle`). Glossary: "Plain list".
import type { Category } from "./categories.ts";

/**
 * Aisles that say nothing about which shop a list is for: the supermarket, the DIY shop and the
 * chemist all sell light bulbs, bin bags and plasters. They count neither way.
 */
const ANY_SHOP: ReadonlySet<Category> = new Set(["Household", "Personal care"]);

/** Below this many food items, an aisle heading would sit over a row or two: a plain list reads the same */
const MIN_FOOD = 2;

/** What the guess reads from a list. Fields older apps' cached lists lack are optional. */
export type ListToGuess = {
  items: readonly { name: string }[];
  aisleOrder?: readonly string[] | null;
  sortByAisle?: boolean | null;
  trip?: { id: string } | null;
};

/**
 * Whether the list sorts into aisles. The household's choice when it made one; otherwise its items
 * decide (guessAisles), held while someone is out shopping for it (holdForTrip).
 */
export function sortsIntoAisles(list: ListToGuess, aisleOf: (name: string) => Category): boolean {
  if (typeof list.sortByAisle === "boolean") return list.sortByAisle;
  const guess = guessAisles(list, aisleOf);
  return list.trip ? holdForTrip(list.trip.id, guess) : guess;
}

/**
 * Yes when someone sorted the list's aisles for its shop, or when at least 2 items are food and
 * they're at least half as many as the unrecognised ones (Other). The bias is towards aisles: a
 * grocery list shown plain loses its walking order, a DIY list shown in aisles is only untidy.
 *
 * Every item counts, ticked ones too: ticking never changes what's on a list, so a list can't
 * change shape in the shop as things go in the basket.
 */
function guessAisles(list: ListToGuess, aisleOf: (name: string) => Category): boolean {
  if (list.aisleOrder && list.aisleOrder.length > 0) return true;
  let food = 0;
  let unknown = 0;
  for (const { name } of list.items) {
    const aisle = aisleOf(name);
    if (aisle === "Other") unknown++;
    else if (!ANY_SHOP.has(aisle)) food++;
  }
  return food >= MIN_FOOD && food * 2 >= unknown;
}

/** The guess as this device first saw it during each trip, by trip id. Lives as long as the page. */
const heldForTrip = new Map<string, boolean>();

/**
 * While someone is out shopping for the list, it keeps the shape this device first saw during the
 * trip, so a housemate adding from home can't regroup the rows under the shopper's thumb.
 */
function holdForTrip(tripId: string, guess: boolean): boolean {
  const held = heldForTrip.get(tripId);
  if (held !== undefined) return held;
  // Trips end within hours; a page open for days needn't remember every one
  if (heldForTrip.size >= 20) heldForTrip.clear();
  heldForTrip.set(tripId, guess);
  return guess;
}

/**
 * What to store when someone switches the list to `sorted`: null when that's what its items say
 * anyway, so the list goes back to following them, else the choice itself.
 */
export function aisleChoiceFor(
  sorted: boolean,
  list: ListToGuess,
  aisleOf: (name: string) => Category,
): boolean | null {
  return sortsIntoAisles({ ...list, sortByAisle: null }, aisleOf) === sorted ? null : sorted;
}

/**
 * The add field's hint. A list with aisles, and an empty one (where people learn quick add), shows
 * the example; a plain list just says where things go, so the hint stays short and never changes.
 */
export function addHint(listName: string, itemCount: number, sorted: boolean): string {
  return sorted || itemCount === 0 ? `Add to ${listName}, e.g. "2 milk"` : `Add to ${listName}`;
}
