import type { Category } from "./categories.ts";

const ANY_SHOP: ReadonlySet<Category> = new Set(["Household", "Personal care"]);

const MIN_FOOD = 2;

export type ListToGuess = {
  items: readonly { name: string }[];
  aisleOrder?: readonly string[] | null;
  sortByAisle?: boolean | null;
  trip?: { id: string } | null;
};

export function sortsIntoAisles(
  list: ListToGuess,
  aisleOf: (name: string) => Category,
  { hold = true }: { hold?: boolean } = {},
): boolean {
  if (typeof list.sortByAisle === "boolean") return list.sortByAisle;
  const guess = guessAisles(list, aisleOf);
  return hold && list.trip ? holdForTrip(list.trip.id, guess) : guess;
}

function guessAisles(list: ListToGuess, aisleOf: (name: string) => Category): boolean {
  let food = 0;
  let unknown = 0;
  for (const { name } of list.items) {
    const aisle = aisleOf(name);
    if (aisle === "Other") unknown++;
    else if (!ANY_SHOP.has(aisle)) food++;
  }
  if (list.aisleOrder && list.aisleOrder.length > 0) return food > 0;
  return food >= MIN_FOOD && food >= unknown;
}

const heldForTrip = new Map<string, boolean>();

function holdForTrip(tripId: string, guess: boolean): boolean {
  const held = heldForTrip.get(tripId);
  if (held !== undefined) return held;
  if (heldForTrip.size >= 20) heldForTrip.clear();
  heldForTrip.set(tripId, guess);
  return guess;
}

export function aisleChoiceFor(
  sorted: boolean,
  list: ListToGuess,
  aisleOf: (name: string) => Category,
): boolean | null {
  if (list.trip) return sorted;
  return guessAisles(list, aisleOf) === sorted ? null : sorted;
}

export function addHint(listName: string, itemCount: number, sorted: boolean): string {
  return sorted || itemCount === 0 ? 'Add, e.g. "2 milk"' : `Add to ${listName}`;
}
