// Last seen: where the others on your trip last ticked something, so people who split up in a shop
// can find each other (docs/features.md, Going shopping). Worked out from the list on this phone;
// nothing about it is stored or sent. Pure, so the trip bar only draws it.
import { firstName } from "@/lib/shared-with.ts";

import type { Aisles } from "./aisles.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import type { Shopper } from "./shopping-trip.ts";

/** After this long it's still worth a look, but no longer where they are */
const FADES_AFTER_MINUTES = 5;

export type LastSeen = {
  id: string;
  name: string;
  /** Null when they've ticked nothing since they joined */
  tick: {
    /** The aisle, or the item itself when no aisle says more */
    place: string;
    isAisle: boolean;
    minutesAgo: number;
    /** Long enough ago that they've probably moved on */
    faded: boolean;
  } | null;
};

/** Where each of these people was last seen, the most recent tick first */
export function lastSeen(
  shoppers: readonly Shopper[],
  items: readonly Pick<ShoppingItem, "name" | "checkedAt" | "checkedBy">[],
  aisles: Pick<Aisles, "of" | "sorted">,
  now: Temporal.Instant,
): LastSeen[] {
  return shoppers
    .map((shopper) => ({ shopper, tick: latestTick(shopper, items) }))
    .toSorted((a, b) => {
      if (!a.tick || !b.tick) return Number(!a.tick) - Number(!b.tick);
      return Temporal.Instant.compare(b.tick.at, a.tick.at);
    })
    .map(({ shopper, tick }) => {
      const who = { id: shopper.id, name: firstName(shopper.name) };
      if (!tick) return { ...who, tick: null };
      // A tick from a phone or server whose clock is ahead counts as now
      const minutesAgo = Math.max(0, Math.floor(now.since(tick.at).total("minutes")));
      const faded = minutesAgo >= FADES_AFTER_MINUTES;
      return { ...who, tick: { ...placeOf(tick.name, aisles), minutesAgo, faded } };
    });
}

/** "just now", "4 min ago" */
export function agoInWords(minutesAgo: number): string {
  return minutesAgo === 0 ? "just now" : `${minutesAgo} min ago`;
}

/** The whole line as a sentence, for screen readers */
export function seenInWords({ name, tick }: LastSeen): string {
  if (!tick) return `${name}'s out too`;
  const ago = agoInWords(tick.minutesAgo);
  return tick.isAisle
    ? `${name} was last seen in ${tick.place}, ${ago}`
    : `${name} last ticked ${tick.place}, ${ago}`;
}

/** What they ticked last since they joined, if it's still on the list */
function latestTick(
  shopper: Shopper,
  items: readonly Pick<ShoppingItem, "name" | "checkedAt" | "checkedBy">[],
): { name: string; at: Temporal.Instant } | null {
  const joined = Temporal.Instant.from(shopper.joinedAt);
  let latest: { name: string; at: Temporal.Instant } | null = null;
  for (const { name, checkedAt, checkedBy } of items) {
    if (checkedAt === null || checkedBy?.id !== shopper.id) continue;
    const at = Temporal.Instant.from(checkedAt);
    if (Temporal.Instant.compare(at, joined) < 0) continue;
    if (!latest || Temporal.Instant.compare(at, latest.at) > 0) latest = { name, at };
  }
  return latest;
}

/** Nobody walks to "Other", and a plain list has no aisles: the item says more there */
function placeOf(
  itemName: string,
  aisles: Pick<Aisles, "of" | "sorted">,
): { place: string; isAisle: boolean } {
  const aisle = aisles.of(itemName);
  const isAisle = aisles.sorted && aisle !== "Other";
  return { place: isAisle ? aisle : itemName, isAisle };
}
