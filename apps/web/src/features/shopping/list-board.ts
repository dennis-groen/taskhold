// What a shopping list looks like right now: its aisles and what's in the cart, its counts, what's New on your trip, and
// what the canvas shows around them. Pure, so the list page only renders what this decides.
import { inAisles, type Aisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { firstNames, newSinceTrip, tripOf, type TripView } from "./shopping-trip.ts";

export type ListSection = {
  /** Null when nothing needs a label: a plain list, or a list with one aisle */
  category: Category | null;
  /** To get, A to Z, with ticks still settling in their place */
  items: ShoppingItem[];
  /** Still to get in this section; a settling tick isn't */
  left: number;
};

export type ListBoard = {
  /** Aisles with something in them, in walking order; none once everything's in the cart */
  sections: ListSection[];
  /** Ticked and settled, latest first */
  cart: ShoppingItem[];
  /** Things to get in more than one aisle: shows the Sort aisles link */
  inAisles: boolean;
  left: number;
  /** Everything ticked, settling ticks too */
  ticked: ShoppingItem[];
  allTicked: boolean;
  /** The viewer is out shopping for this list */
  shopping: boolean;
  /** The list's trip, and who's on it */
  trip: TripView;
  /** Housemates' additions since the viewer left, only on their own trip */
  newIds: ReadonlySet<string>;
  /** Clear ticked on your own trip with everything ticked is "Done shopping" */
  clearFinishesTrip: boolean;
};

const NONE: ReadonlySet<string> = new Set();
const NO_HOLDS: ReadonlyMap<string, string> = new Map();

export function listBoard(
  list: ShoppingList,
  {
    aisles,
    settling,
    heldInCart = NO_HOLDS,
    viewerId,
  }: {
    aisles: Aisles;
    /** Ticks and unticks held where they were made: yours, and housemates' ticks */
    settling: ReadonlySet<string>;
    /** Of those, the ones unticked in the cart, with when each had been ticked */
    heldInCart?: ReadonlyMap<string, string>;
    viewerId: string;
  },
): ListBoard {
  const { sections, cart } = aislesAndCart(list.items, aisles, settling, heldInCart);
  const ticked = list.items.filter((item) => item.checked);
  const left = list.items.length - ticked.length;
  const allTicked = list.items.length > 0 && left === 0;
  // While you're out shopping, what housemates added since you left is marked New
  const trip = tripOf(list, viewerId);
  const shopping = trip.me !== null;
  return {
    sections,
    cart,
    inAisles:
      sections.filter((section) => section.category !== null && section.left > 0).length > 1,
    left,
    ticked,
    allTicked,
    shopping,
    trip,
    newIds: trip.me ? newSinceTrip(list.items, trip.me) : NONE,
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
    borrowedUnused = false,
  }: {
    finished: boolean;
    historyCount: number;
    launchpadOpen: boolean;
    /** The launchpad offers other lists' regulars, and none of them has been added */
    borrowedUnused?: boolean;
  },
): { launchpad: boolean; empty: "finished" | "first-item" | null } {
  return {
    // Other lists' regulars step aside once the list has things of its own instead
    launchpad: !finished && historyCount > 0 && launchpadOpen && !(borrowedUnused && itemCount > 0),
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

/** Whether this list's shopping is done, carried across renders, for the empty list to say so */
export type Finish = {
  trip: TripView;
  /** Cleared here with everything ticked, or over for the viewer and those they were out with */
  finished: "here" | "together" | null;
  /** "Noor", "Noor and Sam": who the viewer was out with */
  company: string | null;
};

/**
 * The next state; `prev` itself when nothing changes. Someone you're out with finishing ends
 * your trip and empties the list without a tap here, so the list says what happened. Not who did
 * it: it can also have been you, on another device.
 */
export function finishFor(prev: Finish, now: { trip: TripView; itemCount: number }): Finish {
  const nextTrip = !prev.trip.me && now.trip.me !== null;
  // Someone else's finish is old news once there's something to get again
  const refilled = prev.finished === "together" && now.itemCount > 0;
  if (nextTrip || refilled) return { trip: now.trip, finished: null, company: null };
  if (prev.trip.trip?.id === now.trip.trip?.id && sameShoppers(prev.trip, now.trip)) return prev;
  if (prev.finished === "here" || !endedForUs(prev.trip, now)) return { ...prev, trip: now.trip };
  return { trip: now.trip, finished: "together", company: firstNames(prev.trip.others) };
}

/** What the empty list says after a shop, null when none has just finished */
export function finishedWords({ finished, company }: Pick<Finish, "finished" | "company">): string {
  return finished === "together" && company !== null
    ? `Your trip with ${company} is done. Nice one.`
    : "Shopping done. Nice one.";
}

/** The viewer was out with others, and now nobody is and the list is empty */
function endedForUs(was: TripView, now: { trip: TripView; itemCount: number }): boolean {
  const together = was.me !== null && was.others.length > 0;
  return together && now.trip.trip === null && now.itemCount === 0;
}

function sameShoppers(a: TripView, b: TripView): boolean {
  return shopperIds(a) === shopperIds(b);
}

function shopperIds({ me, others }: TripView): string {
  return [me?.id, ...others.map((other) => other.id)].join();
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
 * What's to get under its aisle, and what's in the cart. A held tick stays in its aisle, so rows
 * don't move under a thumb; an untick made in the cart stays there, in its place, the same way.
 */
function aislesAndCart(
  items: ShoppingItem[],
  aisles: Aisles,
  held: ReadonlySet<string>,
  heldInCart: ReadonlyMap<string, string>,
): { sections: ListSection[]; cart: ShoppingItem[] } {
  const inCart = (item: ShoppingItem) =>
    held.has(item.id) ? heldInCart.has(item.id) : item.checked;
  // An untick held in the cart has lost its checkedAt; it keeps the place it had when tapped
  const tickedAt = (item: ShoppingItem) =>
    item.checkedAt ?? heldInCart.get(item.id) ?? item.createdAt;
  const cart = items.filter(inCart).toSorted((a, b) => newestFirst(tickedAt(a), tickedAt(b)));

  const grouped = aisles.sorted ? inAisles(items, (item) => item.name, aisles) : [];
  // Judged on everything on the list, so the last aisle keeps its label as the others empty
  const labelled = grouped.length > 1;
  const sections = (labelled ? grouped : [{ category: null, items }])
    .map(({ category, items: inAisle }) => {
      const here = inAisle.filter((item) => !inCart(item)).toSorted(alphabetical);
      return { category, items: here, left: here.filter((item) => !item.checked).length };
    })
    .filter((section) => section.items.length > 0);
  return { sections, cart };
}
