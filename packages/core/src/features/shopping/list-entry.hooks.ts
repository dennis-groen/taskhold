import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import { useWaitingVars } from "../../lib/offline-changes.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";

import { listEntry, listVisit, type ListEntry } from "./list-entry.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listQuery } from "./shopping.queries.ts";

export function useListVisit(listId: string | null): void {
  const queryClient = useQueryClient();
  useQuery({ ...listQuery(listId ?? ""), enabled: listId !== null });
  useWaitingVars(shoppingChanges.add);
  const visit = listVisit(queryClient, listId ?? "");
  useSyncExternalStore(visit.subscribe, visit.snapshot);
  useEffect(
    () => (listId === null ? undefined : listVisit(queryClient, listId).hold()),
    [queryClient, listId],
  );
}

export function useListEntry(listId: string, viewer: PersonSummary): Omit<ListEntry, "hold"> {
  // https://react.dev/reference/react-compiler/directives/use-no-memo
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  return listEntry(queryClient, listId, viewer);
}
