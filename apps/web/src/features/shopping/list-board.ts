// What a shopping list looks like right now: its cards, its counts, what's New on your trip, and
// what the canvas shows around them. Pure, so the list page only renders what this decides.
import { inAisles, type Aisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { newSinceTrip, tripOf } from "./shopping-trip.ts";

export type ListSection = {
  /** null for a plain list's one card */
  category: Category | null;
  /** Open first (A to Z, settling ticks in place), then the cart, latest first */
  items: ShoppingItem[];
  /** Still to get in this section; a settling tick isn't */
  left: number;
};

export type ListBoard = {
  sections: ListSection[];
  /** Sorted into aisles with at least one item: shows the Sort aisles link */
  inAisles: boolean;
  left: number;
  ticked: ShoppingItem[];
  allTicked: boolean;
  /** The viewer is out shopping for this list */
  shopping: boolean;
  /** Housemates' additions since the viewer left, only on their own trip */
  newIds: ReadonlySet<string>;
  /** Clear ticked on your own trip with everything ticked is "Done shopping" */
  clearFinishesTrip: boolean;
};

const NONE: ReadonlySet<string> = new Set();

export function listBoard(
  list: ShoppingList,
  {
    aisles,
    settling,
    viewerId,
  }: { aisles: Aisles; settling: ReadonlySet<string>; viewerId: string },
): ListBoard {
  const aisleSections = byCategory(list.items, aisles);
  const sections = (aisleSections ?? [{ category: null, items: list.items }]).map(
    ({ category, items }) => {
      const { open, checked } = groupItems(items, settling);
      return {
        category,
        items: [...open, ...checked],
        left: open.filter((item) => !item.checked).length,
      };
    },
  );
  const ticked = list.items.filter((item) => item.checked);
  const left = list.items.length - ticked.length;
  const allTicked = list.items.length > 0 && left === 0;
  // While you're out shopping, what housemates added since you left is marked New
  const { trip, mine: shopping } = tripOf(list, viewerId);
  return {
    sections,
    inAisles: aisleSections !== null,
    left,
    ticked,
    allTicked,
    shopping,
    newIds: shopping && trip ? newSinceTrip(list.items, trip, viewerId) : NONE,
    // Clearing ends your own trip too (the API does both), so then it's the step that finishes it
    clearFinishesTrip: shopping && allTicked,
  };
}

/** What the canvas shows besides the cards: the Buy again launchpad, and the empty state */
export function listCanvas(
  { itemCount }: { itemCount: number },
  {
    finished,
    historyCount,
    launchpadOpen,
  }: { finished: boolean; historyCount: number; launchpadOpen: boolean },
): { launchpad: boolean; empty: "finished" | "first-item" | null } {
  return {
    launchpad: !finished && historyCount > 0 && launchpadOpen,
    // "Clear ticked" congratulates instead of asking for a first item. With Buy again history,
    // the launchpad is the empty list's whole canvas.
    empty: itemCount > 0 ? null : finished ? "finished" : historyCount === 0 ? "first-item" : null,
  };
}

/**
 * The launchpad's open state carried across renders. It stays open while you tap several items in
 * a row, instead of vanishing after the first tap. It opens again if the list empties (not after
 * "Clear ticked", which congratulates instead), and starts afresh on another list.
 */
export type Launchpad = { listId: string; open: boolean };

/** The launchpad's next state; `prev` itself when nothing changes */
export function launchpadFor(
  prev: Launchpad | null,
  now: { listId: string; itemCount: number; finished: boolean },
): Launchpad {
  if (prev === null || prev.listId !== now.listId) {
    return { listId: now.listId, open: now.itemCount === 0 };
  }
  if (now.itemCount === 0 && !now.finished && !prev.open) return { listId: now.listId, open: true };
  return prev;
}

/** How many items each aisle has still to get */
export function waitingByAisle(
  items: ShoppingItem[],
  aisleOf: (name: string) => Category,
): Map<Category, number> {
  const waiting = new Map<Category, number>();
  for (const item of items) {
    if (item.checked) continue;
    const aisle = aisleOf(item.name);
    waiting.set(aisle, (waiting.get(aisle) ?? 0) + 1);
  }
  return waiting;
}

/** Latest first. The API's timestamps vary in precision, so compare them as instants, not text. */
function newestFirst(a: string, b: string): number {
  return Temporal.Instant.compare(Temporal.Instant.from(b), Temporal.Instant.from(a));
}

// Case doesn't matter, and numbers sort by value: "Item 2" before "Item 10"
const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** A to Z, so items keep their place in the list while you shop, and are easy to find */
function alphabetical(a: ShoppingItem, b: ShoppingItem): number {
  // Two items with the same name keep a fixed order between them
  return byName.compare(a.name, b.name) || a.id.localeCompare(b.id);
}

/**
 * Splits items into what's left to buy (A to Z) and what's in the cart (latest first, so a tick
 * you just made is easy to find). Items in `settling` were just ticked off here: they stay in
 * place among the open ones for now.
 */
function groupItems(items: ShoppingItem[], settling: ReadonlySet<string>) {
  const inCart = (item: ShoppingItem) => item.checked && !settling.has(item.id);
  const open = items.filter((item) => !inCart(item)).toSorted(alphabetical);
  const checked = items
    .filter(inCart)
    .toSorted((a, b) => newestFirst(a.checkedAt ?? a.createdAt, b.checkedAt ?? b.createdAt));
  return { open, checked };
}

/**
 * Items under their aisle, in the list's walking order, leaving out empty ones. Null for a plain
 * list (plain-lists.ts), and for an empty one, so the list shows no headings at all.
 */
function byCategory(
  items: ShoppingItem[],
  aisles: Aisles,
): { category: Category; items: ShoppingItem[] }[] | null {
  if (!aisles.sorted) return null;
  const sections = inAisles(items, (item) => item.name, aisles);
  return sections.length === 0 ? null : sections;
}
