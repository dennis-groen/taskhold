import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { buyAgainChips, type BuyAgainChipRow, type ChipOptions } from "./buy-again-chips.ts";
import { useListVisit } from "./list-entry.hooks.ts";
import { historyQuery } from "./shopping.queries.ts";

/**
 * The Buy again chips for a list (see buy-again-chips.ts), kept up with the list, the history and
 * this visit's memory. What's due is judged once, when the component mounts, so chips don't
 * reshuffle under the thumb.
 */
export function useBuyAgainChips(
  listId: string,
  viewer: PersonSummary,
  options: Omit<ChipOptions, "now"> = {},
): BuyAgainChipRow {
  // The React Compiler would keep chips from an earlier render: they read the list, the history
  // and the memory from outside React, which it can't see. So this works them out every render.
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  useQuery(historyQuery());
  const [now] = useState(() => Temporal.Now.instant());
  return buyAgainChips(queryClient, listId, viewer, { now, ...options });
}
