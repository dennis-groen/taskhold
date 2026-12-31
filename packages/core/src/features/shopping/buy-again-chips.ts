import type { QueryClient } from "@tanstack/react-query";

import type { PersonSummary } from "../../lib/shared-with.ts";

import { buyAgainFor } from "./buy-again.ts";
import { parseEntry } from "./item-entry.ts";
import { listEntry, offerUndoAll, type Outcome, type PutOptions } from "./list-entry.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

export type BuyAgainChip = {
  name: string;
  quantity: string | null;
  added: boolean;
};

export type ChipOptions = {
  now: Temporal.Instant;
  typed?: string;
  limit?: number;
  fromOtherLists?: boolean;
  onClash?: PutOptions["onClash"];
};

export type BuyAgainChipRow = {
  chips: BuyAgainChip[];
  label: string;
  fromOtherLists: boolean;
  toggles: boolean;
  tap: (name: string) => Outcome;
  addable: number;
  addAll: () => Outcome[];
};

export function buyAgainChips(
  queryClient: QueryClient,
  listId: string,
  viewer: PersonSummary,
  { now, typed = "", limit, fromOtherLists = false, onClash = "settle" }: ChipOptions,
): BuyAgainChipRow {
  const list = queryClient.getQueryData(listQuery(listId).queryKey);
  const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
  const entry = listEntry(queryClient, listId, viewer);
  const asked = typed.trim() ? parseEntry(typed) : null;
  const isTyping = Boolean(asked?.name);
  const typedQuantity = isTyping ? (asked?.quantity ?? null) : null;

  const borrow = fromOtherLists && !history.some((bought) => bought.listIds?.includes(listId));
  const offered = buyAgainFor(history, list, borrow ? undefined : listId, now)
    .offer(asked?.name ?? "", entry.addedIds())
    .slice(0, limit);
  const chips = offered.map(({ name, quantity }) => ({
    name,
    quantity: typedQuantity ?? quantity,
    added: !isTyping && entry.status(name) === "added",
  }));
  const usual = (name: string) => offered.find((chip) => chip.name === name)?.quantity ?? null;
  const toAdd = chips.filter((chip) => !chip.added);

  return {
    chips,
    label: isTyping ? "Bought before" : "Buy again",
    fromOtherLists: borrow,
    toggles: !isTyping,

    tap: (name) =>
      isTyping
        ? entry.put({ name, quantity: typedQuantity }, { onClash, usualQuantity: usual(name) })
        : entry.tap(name, usual(name), onClash),

    addable: toAdd.length,

    addAll: () => {
      const { outcomes } = entry.putAll(toAdd);
      offerUndoAll(entry, outcomes, list?.name ?? "the list");
      return outcomes;
    },
  };
}
