// Whether a shopping list sorts its items into supermarket aisles, or is a plain list: one card,
// A to Z (docs/proposals/plain-lists.md). The app guesses from the items, and the household can
// say otherwise per list (`sortByAisle`). Glossary: "Plain list".
import type { Category } from "./categories.ts";
import { parseEntry } from "./item-entry.ts";

/**
 * Aisles that say nothing about which shop a list is for: the supermarket, the DIY shop and the
 * chemist all sell light bulbs, bin bags and plasters. They count neither way.
 */
const ANY_SHOP: ReadonlySet<Category> = new Set(["Household", "Personal care"]);

/** Below this many food items, an aisle heading would sit over a row or two: a plain list reads the same */
const MIN_FOOD = 2;

/**
 * Whether the list sorts into aisles. The household's choice when it made one; otherwise yes when
 * at least 2 items are food and there are at least as many food items as unrecognised ones (Other).
 *
 * Every item counts, ticked ones too: ticking never changes what's on a list, so a list can't
 * change shape in the shop. A tie keeps aisles, as every list had them before.
 */
export function sortsIntoAisles(
  items: readonly { name: string }[],
  aisleOf: (name: string) => Category,
  /** The household's choice for this list. Missing in a list cached by an older app. */
  choice: boolean | null | undefined,
): boolean {
  if (typeof choice === "boolean") return choice;
  let food = 0;
  let unknown = 0;
  for (const { name } of items) {
    const aisle = aisleOf(name);
    if (aisle === "Other") unknown++;
    else if (!ANY_SHOP.has(aisle)) food++;
  }
  return food >= MIN_FOOD && food >= unknown;
}

/**
 * What to store when someone switches the list to `sorted`: null when that's what its items say
 * anyway, so the list goes back to following them, else the choice itself.
 */
export function aisleChoiceFor(
  sorted: boolean,
  items: readonly { name: string }[],
  aisleOf: (name: string) => Category,
): boolean | null {
  return sortsIntoAisles(items, aisleOf, null) === sorted ? null : sorted;
}

/**
 * The add field's hint. A list with aisles keeps the grocery example; a plain list takes its own
 * newest item that has an amount, written the way quick add reads it, or no example at all.
 */
export function addHint(
  listName: string,
  items: readonly { name: string; quantity: string | null; createdAt: string }[],
  sorted: boolean,
): string {
  if (sorted) return `Add to ${listName}, e.g. "2 milk"`;
  const example = items
    .toSorted((a, b) =>
      Temporal.Instant.compare(
        Temporal.Instant.from(b.createdAt),
        Temporal.Instant.from(a.createdAt),
      ),
    )
    .map(({ name, quantity }) => (quantity ? `${quantity} ${lowerFirst(name)}` : null))
    .find((typed) => typed !== null && readsBack(typed));
  return example ? `Add to ${listName}, e.g. "${example}"` : `Add to ${listName}`;
}

/** "Light bulbs" → "light bulbs", leaving "AA batteries" and "iPad case" as they are */
function lowerFirst(name: string): string {
  const [first = "", second = ""] = name;
  return second === second.toLowerCase() ? first.toLowerCase() + name.slice(1) : name;
}

/** Quick add reads it as the amount and the name, so the example teaches what it shows */
function readsBack(typed: string): boolean {
  const entry = parseEntry(typed);
  return entry.quantity !== null && entry.name !== "";
}
