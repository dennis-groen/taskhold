import type { QueryClient } from "@tanstack/react-query";

import { inform, offerUndo } from "../../lib/feedback.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";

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

export type NeededItem = {
  key: string;
  name: string;
  needed: string | null;
  lines: string[];
  onList: ShoppingItem | undefined;
  mismatch: { listed: string | null; needed: string } | null;
};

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

function mismatchText({ name, onList, mismatch }: NeededItem): string[] {
  if (!mismatch) return [];
  const listed = mismatch.listed ?? "no amount";
  return [`${onList?.name ?? name}: ${listed} on the list, ${mismatch.needed} needed`];
}

export type ListWithItems = { id: string; name: string; items: readonly ShoppingItem[] };

export type InCart = "none" | "some" | "all";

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

export async function sendLines(
  queryClient: QueryClient,
  { listId, listName, viewer, lines }: SendLines,
): Promise<void> {
  const list = await queryClient.query({ ...listQuery(listId), staleTime: "static" });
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
