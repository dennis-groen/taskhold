import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { PersonSummary } from "../../lib/shared-with.ts";

import { buyAgainChips, type BuyAgainChipRow, type ChipOptions } from "./buy-again-chips.ts";
import { useListVisit } from "./list-entry.hooks.ts";
import { historyQuery } from "./shopping.queries.ts";

export function useBuyAgainChips(
  listId: string,
  viewer: PersonSummary,
  options: Omit<ChipOptions, "now"> = {},
): BuyAgainChipRow {
  // https://react.dev/reference/react-compiler/directives/use-no-memo
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  useQuery(historyQuery());
  const [now] = useState(() => Temporal.Now.instant());
  return buyAgainChips(queryClient, listId, viewer, { now, ...options });
}
