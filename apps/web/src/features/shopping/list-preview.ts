// What the Shopping overview says about a list without opening it: the first things to get, in the
// order the list shows them, and who's out shopping for it. Pure, so the row only draws it.
import { firstName } from "@/lib/shared-with.ts";

import type { Aisles } from "./aisles.ts";
import { listBoard } from "./list-board.ts";
import type { ShoppingList, ShoppingListSummary } from "./shopping.api.ts";
import { tripOf } from "./shopping-trip.ts";

/** More names than a phone's row has room for; the row cuts the line off where it ends */
const NAMES_SHOWN = 6;

const NOTHING_HELD: ReadonlySet<string> = new Set();

export type ListPreview = {
  /** The next things to get, as the list orders them */
  next: string[];
  /** How many more there are after those */
  more: number;
  /** "Noor is out shopping", or null when nobody is */
  trip: string | null;
};

export function listPreview(list: ShoppingList, aisles: Aisles, viewerId: string): ListPreview {
  const { sections } = listBoard(list, { aisles, settling: NOTHING_HELD, viewerId });
  const names = sections
    .flatMap((section) => section.items)
    .filter((item) => !item.checked)
    .map((item) => item.name);
  return {
    next: names.slice(0, NAMES_SHOWN),
    more: Math.max(0, names.length - NAMES_SHOWN),
    trip: tripLine(list, viewerId),
  };
}

function tripLine(list: ShoppingList, viewerId: string): string | null {
  const { trip, mine } = tripOf(list, viewerId);
  if (!trip) return null;
  return mine
    ? "You're out shopping"
    : `${firstName(trip.shopper?.name ?? "Someone")} is out shopping`;
}

/** The next list with something to get, offered once this one's shopping is done; null for none */
export function nextToShop(
  lists: readonly ShoppingListSummary[],
  doneId: string,
): ShoppingListSummary | null {
  return lists.find((list) => list.id !== doneId && list.openCount > 0) ?? null;
}
