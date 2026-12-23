// Putting a few lines of text on a list at once, the meals page's Send to list and its week's
// shop: each line is read as quick add reads it ("2 onions" is onions, 2), lines for the same thing
// become one with their amounts added up, something already waiting on the list is left as it is
// (its amount too, and the toast says when that isn't what's needed), something ticked is
// unticked, and one Undo takes all of it back.
import type { QueryClient } from "@tanstack/react-query";

import { inform, offerUndo } from "@/lib/feedback.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { addAmounts, fitAmount, coversAmount } from "./item-amounts.ts";
import { findOnList, itemKey, parseEntry } from "./item-entry.ts";
import { listEntry } from "./list-entry.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";

export type SendLines = {
  listId: string;
  listName: string;
  viewer: PersonSummary;
  lines: readonly string[];
};

/** One thing some lines ask for */
export type NeededItem = {
  key: string;
  name: string;
  /** All of it that's needed, or null when no line gives an amount */
  needed: string | null;
  /** The lines that ask for it, as written */
  lines: string[];
  /** The item on the list that's the same thing, waiting or ticked */
  onList: ShoppingItem | undefined;
  /**
   * When the list says, or will say, too little, or an amount that can't be compared with what's
   * needed: another one already there, or a sum too long for an item
   */
  mismatch: { listed: string | null; needed: string } | null;
};

/** What `lines` ask for, one per thing in the order written, held against the list's items */
export function neededItems(
  lines: readonly string[],
  items: readonly ShoppingItem[],
): NeededItem[] {
  const byKey = new Map<string, { name: string; amounts: (string | null)[]; lines: string[] }>();
  for (const line of lines) {
    const { name, quantity } = parseEntry(line);
    if (!name) continue;
    const key = itemKey(name);
    const thing = byKey.get(key) ?? { name, amounts: [], lines: [] };
    // parseEntry drops a count of one, which matters here: two meals with "1 onion" need 2
    thing.amounts.push(quantity ?? (name === line.trim() ? null : "1"));
    thing.lines.push(line);
    byKey.set(key, thing);
  }
  return [...byKey].map(([key, { name, amounts, lines: from }]) => {
    const needed = addAmounts(amounts);
    const onList = findOnList(items, name);
    const listed = onList ? onList.quantity : needed && fitAmount(needed);
    const mismatch = needed === null || coversAmount(listed, needed) ? null : { listed, needed };
    return { key, name, needed, lines: from, onList, mismatch };
  });
}

/** "Onion: 1 on the list, 2 needed" */
function mismatchText({ name, onList, mismatch }: NeededItem): string[] {
  if (!mismatch) return [];
  const listed = mismatch.listed ?? "no amount";
  return [`${onList?.name ?? name}: ${listed} on the list, ${mismatch.needed} needed`];
}

export type ListWithItems = { id: string; name: string; items: readonly ShoppingItem[] };

/** How much of what's needed is ticked off, in the cart: none of it, some of it, or all */
export type InCart = "none" | "some" | "all";

/**
 * The first of `lists` with everything `lines` ask for on it, so there's nothing to send, with the
 * amounts on it that fall short. One where it's all still waiting goes before one where some of it
 * is in the cart. Null when there's none.
 */
export function listHolding(
  lines: readonly string[],
  lists: readonly ListWithItems[],
): { list: ListWithItems; short: string[]; inCart: InCart } | null {
  const holding = lists.flatMap((list) => {
    const things = neededItems(lines, list.items);
    if (things.length === 0 || things.some(({ onList }) => !onList)) return [];
    const ticked = things.filter(({ onList }) => onList?.checked).length;
    const inCart: InCart = ticked === 0 ? "none" : ticked < things.length ? "some" : "all";
    return [{ list, short: things.flatMap(mismatchText), inCart }];
  });
  return holding.find(({ inCart }) => inCart === "none") ?? holding[0] ?? null;
}

/**
 * Puts `lines` on the list and says what happened: "Added 4 to Groceries · 2 already there", with
 * Undo. A list that isn't on the device is fetched first; when that fails, the error is the
 * caller's to show.
 */
export async function sendLines(
  queryClient: QueryClient,
  { listId, listName, viewer, lines }: SendLines,
): Promise<void> {
  const list = await queryClient.ensureQueryData(listQuery(listId));
  const things = neededItems(lines, list.items);
  if (things.length === 0) return;

  const { count, undo } = listEntry(queryClient, listId, viewer).putAll(
    things.map(({ name, needed }) => ({ name, quantity: needed && fitAmount(needed) })),
  );
  const already = things.length - count;
  const mismatches = things.flatMap(mismatchText);
  if (count === 0) {
    const message = `Everything's on ${listName} already`;
    if (mismatches.length === 0) inform(message);
    else inform(message, sentences(mismatches));
    return;
  }
  const there = already > 0 ? [`${already} already there`] : [];
  offerUndo(`Added ${count} to ${listName}`, () => void undo(), {
    detail: mismatches.length > 0 ? sentences([...there, ...mismatches]) : there[0],
  });
}

const sentences = (parts: readonly string[]) => `${parts.join(". ")}.`;
