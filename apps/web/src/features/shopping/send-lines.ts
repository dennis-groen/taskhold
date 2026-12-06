// Putting a few lines of text on a list at once, the meals page's Send to list: each line is read
// as quick add reads it ("2 onions" is onions, 2), something already waiting on the list is left
// as it is (its amount too), something ticked is unticked, and one Undo takes all of it back.
import type { QueryClient } from "@tanstack/react-query";

import { inform, offerUndo } from "@/lib/feedback.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { itemKey, parseEntry, type Entry } from "./item-entry.ts";
import { listEntry } from "./list-entry.ts";
import { listQuery } from "./shopping.queries.ts";
import { m } from "@/paraglide/messages.js";

export type SendLines = {
  listId: string;
  listName: string;
  viewer: PersonSummary;
  lines: readonly string[];
};

/**
 * Puts `lines` on the list and says what happened: "Added 4 to Groceries · 2 already there", with
 * Undo. A list that isn't on the device is fetched first; when that fails, the error is the
 * caller's to show.
 */
export async function sendLines(
  queryClient: QueryClient,
  { listId, listName, viewer, lines }: SendLines,
): Promise<void> {
  await queryClient.ensureQueryData(listQuery(listId));
  const entries = distinct(lines.map((line) => parseEntry(line)).filter((entry) => entry.name));
  if (entries.length === 0) return;

  const { count, undo } = listEntry(queryClient, listId, viewer).putAll(entries);
  const already = entries.length - count;
  if (count === 0) {
    inform(m.shopping_everything_on_already({ list: listName }));
    return;
  }
  offerUndo(m.shopping_added_count_to({ count, list: listName }), () => void undo(), {
    detail: already > 0 ? m.shopping_already_there({ count: already }) : undefined,
  });
}

/** The first of each thing, so "Basil" and "basil" go on the list once */
function distinct(entries: Entry[]): Entry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = itemKey(entry.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
