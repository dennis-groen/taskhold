// The Buy again chips on one list, wherever they show: over the dock's field, on an empty list's
// launchpad, and on the overview. One place decides which chips show and with what amount (what's
// typed wins over the usual amount), keeps chips added this visit in place as "✓ Added", and says
// what a tap or "Add these N" does. What putting something on the list means is list-entry.ts's;
// which past buys to offer is buy-again.ts's. Components only draw the row.
import type { QueryClient } from "@tanstack/react-query";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { buyAgainFor } from "./buy-again.ts";
import { parseEntry } from "./item-entry.ts";
import { listEntry, offerUndoAll, type Outcome, type PutOptions } from "./list-entry.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

export type BuyAgainChip = {
  name: string;
  /** What a tap adds when the list hasn't got it: the typed amount, else its usual one */
  quantity: string | null;
  /** Added on this visit and still waiting; a tap takes it back off. Never while typing. */
  added: boolean;
};

export type ChipOptions = {
  /** Judged at this moment: what's due, and what was just bought */
  now: Temporal.Instant;
  /** What's typed in the field: narrows the chips, and its amount wins */
  typed?: string;
  /** Show no more than this many */
  limit?: number;
  /** On a list nothing was ever bought from, offer the regulars of the household's other lists */
  fromOtherLists?: boolean;
  /** When the list has it already: ask (the dock's clash card) or settle it straight away */
  onClash?: PutOptions["onClash"];
};

export type BuyAgainChipRow = {
  chips: BuyAgainChip[];
  /** Names the row for screen readers */
  label: string;
  /** They're regulars of other lists, since this one has none yet */
  fromOtherLists: boolean;
  /** Chips say whether they're added, and a tap on an added one takes it back. Not while typing. */
  toggles: boolean;
  /**
   * A tap on a chip: takes back what this visit added, or else puts it on the list. While typing
   * it always puts, with the typed amount.
   */
  tap: (name: string) => Outcome;
  /** How many chips "Add these N" would add */
  addable: number;
  /** Puts every chip not added yet on the list, and offers one Undo for all of them */
  addAll: () => Outcome[];
};

/** The Buy again chips for `listId` as they are now, as `viewer` */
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
