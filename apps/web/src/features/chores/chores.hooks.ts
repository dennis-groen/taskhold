import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { dueGroup, today } from "@/lib/dates.ts";
import { useWaitingVars } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import type { Chore } from "./chores.api.ts";
import {
  choreActionCommands,
  choresOnScreen,
  heldVersion,
  manageChoreCommands,
  watchHeld,
  type ChoreActionCommands,
  type ManageChoreCommands,
} from "./chore-commands.ts";
import { choreChanges } from "./chores.changes.ts";
import { choresQuery } from "./chores.queries.ts";

/** The household's chores, waiting for them to load */
export function useChores(): Chore[] {
  const { data: all } = useSuspenseQuery(choresQuery());
  return useWithoutHeld(all);
}

/** `chores` without the ones deleted and waiting out their Undo (chore-commands.ts) */
function useWithoutHeld(chores: Chore[]): Chore[] {
  const queryClient = useQueryClient();
  useSyncExternalStore(
    (onChange) => watchHeld(queryClient, onChange),
    () => heldVersion(queryClient),
  );
  return choresOnScreen(queryClient, chores);
}

/**
 * Doing a chore: marking it done, skipping it this time, putting it off to tomorrow, and taking
 * the newest of those back (chore-commands.ts decides what each sends and what the toast says).
 */
export function useChoreActions(viewer: PersonSummary): ChoreActionCommands {
  return choreActionCommands(useQueryClient(), viewer);
}

/** Chore ids marked done on this device whose completion is still waiting to reach the server */
export function usePendingCompletionIds(): Set<string> {
  return new Set(useWaitingVars(choreChanges.complete).map((vars) => vars.choreId));
}

/** The household's chores once they've loaded, for pages that don't wait for them (empty until then) */
export function useChoreList(): Chore[] {
  const { data: all = [] } = useQuery(choresQuery());
  return useWithoutHeld(all);
}

/** How many chores are late, for the badge on the Chores tab. Zero until they've loaded. */
export function useOverdueCount(): number {
  const chores = useChoreList();
  const on = today();
  return chores.filter((chore) => !chore.done && dueGroup(chore.dueOn, on) === "overdue").length;
}

/**
 * Making, changing and removing chores (chore-commands.ts). They show on screen straight away,
 * wait for a connection, and survive a restart. `members` is who a chore can be assigned to.
 */
export function useManageChores(members: NonNullable<Chore["assignee"]>[]): ManageChoreCommands {
  return manageChoreCommands(useQueryClient(), members);
}
