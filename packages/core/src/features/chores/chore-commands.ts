import type { QueryClient } from "@tanstack/react-query";

import { runChange, startChange, type UndoOffer } from "../../lib/offline-changes.ts";
import { createUndoHold } from "../../lib/undo-hold.ts";
import { summaryOf, type PersonSummary } from "../../lib/shared-with.ts";
import { repeatChange } from "../../lib/repeat-rules.ts";
import { platform } from "../../lib/platform.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";
import { actionToast, choreActions, type ChoreAction } from "./chore-actions.ts";
import { choreChanges, markedDone } from "./chores.changes.ts";

export const deletedChores = createUndoHold();

type Assignee = NonNullable<Chore["assignee"]>;

export type ChoreActionCommands = {
  markDone: (chore: Chore, on: string, onUndo?: () => void) => Chore;
  skip: (chore: Chore, on: string) => void;
  putOff: (chore: Chore, on: string) => void;
  undo: (choreId: string, entryId: string) => void;
};

export function choreActionCommands(
  queryClient: QueryClient,
  viewer: PersonSummary,
): ChoreActionCommands {
  const by = summaryOf(viewer);

  return {
    markDone: (chore, on, onUndo) => {
      const entry = newEntry(chore);
      startChange(
        queryClient,
        choreChanges.complete,
        { on, by, ...entry },
        offer(chore, "markDone", on, onUndo),
      );
      return markedDone(chore, by, on, entry.entryId);
    },
    skip: (chore, on) =>
      startChange(
        queryClient,
        choreChanges.skip,
        { today: on, by, ...newEntry(chore) },
        offer(chore, "skip", on),
      ),
    putOff: (chore, on) => {
      const moved = choreActions(chore, on).putOff;
      if (!moved) return;
      startChange(
        queryClient,
        choreChanges.putOff,
        {
          choreId: chore.id,
          dueOn: moved.dueOn,
          ifDueOn: chore.dueOn ?? undefined,
          ifLastOn: lastOn(chore),
        },
        offer(chore, "putOff", on),
      );
    },
    undo: (choreId, entryId) =>
      startChange(queryClient, choreChanges.takeBack, { choreId, entryId }),
  };
}

const lastOn = (chore: Chore) => chore.lastCompletion?.completedOn ?? null;

const newEntry = (chore: Chore) => ({
  choreId: chore.id,
  entryId: platform().newId(),
  lastOn: lastOn(chore),
});

function offer(
  chore: Chore,
  action: ChoreAction,
  on: string,
  onUndo?: () => void,
): UndoOffer | undefined {
  const toast = actionToast(chore, action, on);
  return toast ? { ...toast, onUndo } : undefined;
}

export type ManageChoreCommands = {
  add: (input: ChoreInput) => void;
  save: (chore: Chore, input: ChoreInput) => void;
  remove: (chore: Chore) => void;
  clearDone: (done: readonly Chore[]) => void;
};

export function manageChoreCommands(
  queryClient: QueryClient,
  members: readonly Assignee[],
): ManageChoreCommands {
  const assigneeOf = (assigneeId: string | null) =>
    members.find((member) => member.id === assigneeId) ?? null;
  const remove = (choreId: string) => runChange(queryClient, choreChanges.remove, choreId);

  return {
    add: (input) =>
      startChange(queryClient, choreChanges.add, {
        ...input,
        id: platform().newId(),
        assignee: assigneeOf(input.assigneeId),
      }),
    save: (chore, input) => {
      const changes = changedFields(chore, input);
      if (Object.keys(changes).length === 0) return;
      startChange(queryClient, choreChanges.edit, {
        choreId: chore.id,
        changes,
        assignee: assigneeOf(input.assigneeId),
      });
    },
    remove: (chore) =>
      deletedChores.hold(queryClient, [chore.id], { message: `${chore.name} deleted` }, () =>
        remove(chore.id),
      ),
    clearDone: (done) => {
      const ids = done.map((chore) => chore.id);
      deletedChores.hold(
        queryClient,
        ids,
        { message: done.length === 1 ? "1 chore cleared" : `${done.length} chores cleared` },
        () => Promise.all(ids.map(remove)),
      );
    },
  };
}

function changedFields(chore: Chore, input: ChoreInput): Partial<ChoreInput> {
  const changes: Partial<ChoreInput> = {};
  if (input.name !== chore.name) changes.name = input.name;
  if (input.notes !== (chore.notes ?? null)) changes.notes = input.notes;
  if (input.dueOn !== chore.dueOn) changes.dueOn = input.dueOn;
  if (input.assigneeId !== (chore.assignee?.id ?? null)) changes.assigneeId = input.assigneeId;
  return { ...changes, ...repeatChange(chore, input) };
}
