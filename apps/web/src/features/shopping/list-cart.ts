// The moments around a list's In cart card: which of a housemate's ticks to hold where they are,
// what the folded card says went in last, and what screen readers hear as things move. Pure, so
// shopping-card.hooks.ts only passes it the items and the time.
import { firstName } from "@/lib/shared-with.ts";

import type { ShoppingItem } from "./shopping.api.ts";

/** A housemate's ticks held on this screen. A value: housemateHolds returns the next one. */
export type HousemateHolds = {
  /** Everything ticked, as last seen */
  readonly ticked: ReadonlySet<string>;
  /** A housemate's ticks held where they are until the wait they joined is over */
  readonly held: ReadonlySet<string>;
  /** Whether a wait was running last time */
  readonly waiting: boolean;
};

/**
 * The next holds, given the items now and whether a wait is running. A tick someone else just made
 * is held, so rows don't move under the viewer's thumb; once the wait it joined ends, it's let go.
 * Nothing is held at first (`previous` null), for the viewer's own ticks from another device, or
 * for an untick or a removal. Returns `previous` itself when nothing changed.
 */
export function housemateHolds(
  previous: HousemateHolds | null,
  items: readonly ShoppingItem[],
  viewerId: string,
  waiting: boolean,
): HousemateHolds {
  const ticked = new Set(items.filter((item) => item.checked).map((item) => item.id));
  if (!previous) return { ticked, held: new Set(), waiting };
  const sameTicks =
    ticked.size === previous.ticked.size && [...ticked].every((id) => previous.ticked.has(id));
  if (sameTicks && waiting === previous.waiting) return previous;
  const fresh = items
    .filter((item) => item.checked && !previous.ticked.has(item.id))
    .filter((item) => item.checkedBy !== null && item.checkedBy.id !== viewerId)
    .map((item) => item.id);
  const kept = previous.waiting && !waiting ? [] : [...previous.held];
  return { ticked, held: new Set([...kept, ...fresh]), waiting };
}

/**
 * The tick In cart shows under its name: the latest by a housemate, so yours can't hide theirs.
 * With none, your own latest, but not on your own trip: there it's what you just did.
 */
export function cartPreview(
  cart: readonly ShoppingItem[],
  viewerId: string,
  onMyTrip: boolean,
): { name: string; by: string | null } | null {
  const theirs = cart.find((item) => item.checkedBy && item.checkedBy.id !== viewerId);
  if (theirs?.checkedBy) return { name: theirs.name, by: firstName(theirs.checkedBy.name) };
  const latest = cart[0];
  return latest && !onMyTrip ? { name: latest.name, by: null } : null;
}

/**
 * What screen readers hear when the cart changes, so a row that leaves doesn't just vanish: "Eggs
 * moved to In cart", "Noor put eggs in the cart", "Eggs back on the list". Nothing for what was
 * cleared off the list: its toast says it.
 */
export function cartAnnouncement(
  before: readonly string[],
  cart: readonly ShoppingItem[],
  items: readonly ShoppingItem[],
  viewerId: string,
): string {
  const now = new Set(cart.map((item) => item.id));
  const added = cart.filter((item) => !before.includes(item.id));
  const back = items.filter((item) => before.includes(item.id) && !now.has(item.id));
  const [moved, ...more] = added.length > 0 ? added : back;
  if (!moved) return "";
  if (added.length === 0) {
    return `${more.length > 0 ? more.length + 1 : moved.name} back on the list`;
  }
  if (more.length > 0) return `${more.length + 1} moved to In cart`;
  // A housemate's tick says who, so it doesn't seem to move by itself
  const by = moved.checkedBy && moved.checkedBy.id !== viewerId ? moved.checkedBy : null;
  return by
    ? `${firstName(by.name)} put ${moved.name} in the cart`
    : `${moved.name} moved to In cart`;
}
