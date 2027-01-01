import type { Aisles } from "./aisles.ts";
import { listBoard } from "./list-board.ts";
import type { ShoppingList, ShoppingListSummary } from "./shopping.api.ts";
import { shoppingWith } from "./shopping-trip.ts";

const NAMES_SHOWN = 6;

const NOTHING_HELD: ReadonlySet<string> = new Set();

export type ListPreview = {
  next: string[];
  more: number;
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
    trip: shoppingWith(list, viewerId),
  };
}

export function listContents(
  { itemCount, openCount }: Pick<ShoppingListSummary, "itemCount" | "openCount">,
  preview: ListPreview | undefined,
): string {
  if (itemCount === 0) return "Nothing on it yet";
  if (openCount === 0) return "All in the cart";
  if (!preview || preview.next.length === 0) {
    return `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  }
  const names = preview.next.join(", ");
  return preview.more > 0 ? `${names} and ${preview.more} more` : names;
}

export function nextToShop(
  lists: readonly ShoppingListSummary[],
  doneId: string,
): ShoppingListSummary | null {
  return lists.find((list) => list.id !== doneId && list.openCount > 0) ?? null;
}
