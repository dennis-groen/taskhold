import { inAisles, type Aisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { clearTicked, type ClearTicked } from "./clear-ticked.ts";
import { firstNames, newSinceTrip, tripOf, type TripView } from "./shopping-trip.ts";

export type ListSection = {
  category: Category | null;
  items: ShoppingItem[];
  left: number;
};

export type ListBoard = {
  sections: ListSection[];
  cart: ShoppingItem[];
  inAisles: boolean;
  left: number;
  ticked: ShoppingItem[];
  allTicked: boolean;
  shopping: boolean;
  trip: TripView;
  newIds: ReadonlySet<string>;
  clear: ClearTicked;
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
    settling: ReadonlySet<string>;
    heldInCart?: ReadonlyMap<string, string>;
    viewerId: string;
  },
): ListBoard {
  const { sections, cart } = aislesAndCart(list.items, aisles, settling, heldInCart);
  const ticked = list.items.filter((item) => item.checked);
  const left = list.items.length - ticked.length;
  const allTicked = list.items.length > 0 && left === 0;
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
    clear: clearTicked(list, viewerId),
  };
}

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
    borrowedUnused?: boolean;
  },
): { launchpad: boolean; empty: "finished" | "first-item" | null } {
  return {
    launchpad: !finished && historyCount > 0 && launchpadOpen && !(borrowedUnused && itemCount > 0),
    empty: itemCount > 0 ? null : finished ? "finished" : historyCount === 0 ? "first-item" : null,
  };
}

export type Launchpad = { listId: string; open: boolean };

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

export type Finish = {
  trip: TripView;
  finished: "here" | "together" | null;
  company: string | null;
};

export function finishFor(prev: Finish, now: { trip: TripView; itemCount: number }): Finish {
  const nextTrip = !prev.trip.me && now.trip.me !== null;
  const refilled = prev.finished === "together" && now.itemCount > 0;
  if (nextTrip || refilled) return { trip: now.trip, finished: null, company: null };
  if (prev.trip.trip?.id === now.trip.trip?.id && sameShoppers(prev.trip, now.trip)) return prev;
  if (prev.finished === "here" || !endedForUs(prev.trip, now)) return { ...prev, trip: now.trip };
  return { trip: now.trip, finished: "together", company: firstNames(prev.trip.others) };
}

export function finishedWords({ finished, company }: Pick<Finish, "finished" | "company">): string {
  return finished === "together" && company !== null
    ? `Your trip with ${company} is done. Nice one.`
    : "Shopping done. Nice one.";
}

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

function newestFirst(a: string, b: string): number {
  return Temporal.Instant.compare(Temporal.Instant.from(b), Temporal.Instant.from(a));
}

const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function alphabetical(a: ShoppingItem, b: ShoppingItem): number {
  return byName.compare(a.name, b.name) || a.id.localeCompare(b.id);
}

function aislesAndCart(
  items: ShoppingItem[],
  aisles: Aisles,
  held: ReadonlySet<string>,
  heldInCart: ReadonlyMap<string, string>,
): { sections: ListSection[]; cart: ShoppingItem[] } {
  const inCart = (item: ShoppingItem) =>
    held.has(item.id) ? heldInCart.has(item.id) : item.checked;
  const tickedAt = (item: ShoppingItem) =>
    item.checkedAt ?? heldInCart.get(item.id) ?? item.createdAt;
  const cart = items.filter(inCart).toSorted((a, b) => newestFirst(tickedAt(a), tickedAt(b)));

  const grouped = aisles.sorted ? inAisles(items, (item) => item.name, aisles) : [];
  const labelled = grouped.length > 1;
  const sections = (labelled ? grouped : [{ category: null, items }])
    .map(({ category, items: inAisle }) => {
      const here = inAisle.filter((item) => !inCart(item)).toSorted(alphabetical);
      return { category, items: here, left: here.filter((item) => !item.checked).length };
    })
    .filter((section) => section.items.length > 0);
  return { sections, cart };
}
