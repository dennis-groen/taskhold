import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { today } from "../../lib/dates.ts";
import { useWaitingVars } from "../../lib/offline-changes.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";
import { useOnScreen } from "../../lib/undo-hold.ts";

import { overdueCount } from "./chore-board.ts";
import type { Chore } from "./chores.api.ts";
import {
  choreActionCommands,
  deletedChores,
  manageChoreCommands,
  type ChoreActionCommands,
  type ManageChoreCommands,
} from "./chore-commands.ts";
import { choreChanges } from "./chores.changes.ts";
import { choresQuery } from "./chores.queries.ts";

export function useChores(): Chore[] {
  const { data: all } = useSuspenseQuery(choresQuery());
  return useOnScreen(deletedChores, all);
}

export function useChoreActions(viewer: PersonSummary): ChoreActionCommands {
  return choreActionCommands(useQueryClient(), viewer);
}

export function usePendingCompletionIds(): Set<string> {
  return new Set(useWaitingVars(choreChanges.complete).map((vars) => vars.choreId));
}

export function useChoreList(): Chore[] {
  const { data: all = [] } = useQuery(choresQuery());
  return useOnScreen(deletedChores, all);
}

export function useOverdueCount(): number {
  return overdueCount(useChoreList(), today());
}

export function useManageChores(members: NonNullable<Chore["assignee"]>[]): ManageChoreCommands {
  return manageChoreCommands(useQueryClient(), members);
}
