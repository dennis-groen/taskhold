import { firstName } from "../../lib/shared-with.ts";

import type { ShoppingItem } from "./shopping.api.ts";

export type HousemateHolds = {
  readonly ticked: ReadonlySet<string>;
  readonly held: ReadonlySet<string>;
  readonly waiting: boolean;
};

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
  const by = moved.checkedBy && moved.checkedBy.id !== viewerId ? moved.checkedBy : null;
  return by
    ? `${firstName(by.name)} put ${moved.name} in the cart`
    : `${moved.name} moved to In cart`;
}
