import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import { useWaitingVars } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import {
  holdListMemory,
  listEntry,
  listMemory,
  subscribeToListMemory,
  type ListEntry,
} from "./list-entry.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listQuery } from "./shopping.queries.ts";

/**
 * Follows a visit to `listId` from a component: holds the list's memory while mounted, and
 * re-renders when the memory, the list, or its waiting adds change. Whatever reads them should
 * do so again on every render (see useListEntry).
 */
export function useListVisit(listId: string): void {
  const queryClient = useQueryClient();
  useQuery(listQuery(listId));
  useWaitingVars(shoppingChanges.add);
  useSyncExternalStore(
    (onChange) => subscribeToListMemory(queryClient, onChange),
    () => listMemory(queryClient, listId),
  );
  useEffect(() => holdListMemory(queryClient, listId), [queryClient, listId]);
}

/** Putting things on a list from a component (see list-entry.ts), for the length of a visit */
export function useListEntry(listId: string, viewer: PersonSummary): Omit<ListEntry, "hold"> {
  // The React Compiler would keep `status` and `addedIds` answers from an earlier render: they
  // read the memory, the list and the waiting adds from outside React, which it can't see. So this
  // hook hands out a new entry on every render, and components ask it again each time.
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  return listEntry(queryClient, listId, viewer);
}
