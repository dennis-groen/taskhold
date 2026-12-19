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
 * decide (guessAisles), held while someone is out shopping for it (holdForTrip). Pass `hold: false`
 * until the household's moved items are on the device, so a guess made without them isn't held.
 */
export function sortsIntoAisles(
  list: ListToGuess,
  aisleOf: (name: string) => Category,
  { hold = true }: { hold?: boolean } = {},
): boolean {
  if (typeof list.sortByAisle === "boolean") return list.sortByAisle;
  const guess = guessAisles(list, aisleOf);
  return hold && list.trip ? holdForTrip(list.trip.id, guess) : guess;
}

/**
 * Yes when someone sorted the list's aisles for its shop (the household saying it's for a
 * supermarket), or when at least 2 items are food and at least as many as the unrecognised ones
 * (Other). A tie keeps aisles, as every list had them before.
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
  return food >= MIN_FOOD && food >= unknown;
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
 * anyway, so the list goes back to following them, else the choice itself. During a trip, null only
 * when both the held shape and the items say it, so the choice doesn't come undone after the trip.
 */
export function aisleChoiceFor(
  sorted: boolean,
  list: ListToGuess,
  aisleOf: (name: string) => Category,
  { hold = true }: { hold?: boolean } = {},
): boolean | null {
  const guess = { ...list, sortByAisle: null };
  const held = sortsIntoAisles(guess, aisleOf, { hold });
  const bare = sortsIntoAisles(guess, aisleOf, { hold: false });
  return held === sorted && bare === sorted ? null : sorted;
}

/**
 * The add field's hint. A list with aisles, and an empty one (where people learn quick add), shows
 * the example; a plain list just says where things go, so the hint stays short and never changes.
 */
export function addHint(listName: string, itemCount: number, sorted: boolean): string {
  return sorted || itemCount === 0 ? `Add to ${listName}, e.g. "2 milk"` : `Add to ${listName}`;
}
