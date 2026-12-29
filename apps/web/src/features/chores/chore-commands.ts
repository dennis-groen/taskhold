// What each thing a person does to the household's chores sends, and what the toast after it says.
// chore-actions.ts decides what an action would do to a chore; this module runs it as a change
// (chores.changes.ts), does nothing when there's nothing to act on, and sends only what changed.
// The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { runChange, startChange, type UndoOffer } from "@/lib/offline-changes.ts";
import { createUndoHold } from "@/lib/undo-hold.ts";
import { summaryOf, type PersonSummary } from "@/lib/shared-with.ts";
import { repeatChange } from "@/lib/repeat-rules.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";
import { actionToast, choreActions, type ChoreAction } from "./chore-actions.ts";
import { choreChanges, markedDone } from "./chores.changes.ts";

/** Chores deleted here that are waiting out their Undo, as deleting one takes its history too */
export const deletedChores = createUndoHold();

type Assignee = NonNullable<Chore["assignee"]>;

export type ChoreActionCommands = {
  /**
   * Marks the chore done on `on` (today on this device) and returns it as it is now, for the page
   * to hold in place. `onUndo` runs if it's taken back.
   */
  markDone: (chore: Chore, on: string, onUndo?: () => void) => Chore;
  /** Moves a repeating chore one repeat on, and says so in its history */
  skip: (chore: Chore, on: string) => void;
  /** Moves the chore to tomorrow when it's due; nothing goes in its history */
  putOff: (chore: Chore, on: string) => void;
  /** Takes back the entry with this id, the newest in the chore's history as shown here */
  undo: (choreId: string, entryId: string) => void;
};

/**
 * Doing a chore as `viewer`. Each action shows straight away and offers Undo with a toast that says
 * when it's next due.
 */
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

/** The day of the newest tick or skip shown for the chore */
const lastOn = (chore: Chore) => chore.lastCompletion?.completedOn ?? null;

/** What a tick or skip of the chore says about the history entry it makes */
const newEntry = (chore: Chore) => ({
  choreId: chore.id,
  entryId: crypto.randomUUID(),
  lastOn: lastOn(chore),
});

/** The Undo toast for `action`, with `onUndo` run first when it's taken back */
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
  /**
   * Sends only what's different from `chore`, so the sheet can close at once and a housemate's
   * change to the rest stays. A failure rolls back with a notice.
   */
  save: (chore: Chore, input: ChoreInput) => void;
  /** Takes the chore off the screen and offers Undo; it's deleted once that closes */
  remove: (chore: Chore) => void;
  /**
   * Deletes the done chores on screen, one by one rather than with the API's clear-done, so a
   * chore a housemate marks done during the Undo window isn't swept up without its own Undo
   */
  clearDone: (done: readonly Chore[]) => void;
};

/** Making, changing and removing chores. `members` is who a chore can be assigned to. */
export function manageChoreCommands(
  queryClient: QueryClient,
  members: readonly Assignee[],
): ManageChoreCommands {
  /** Who `assigneeId` is, for showing it before the API answers */
  const assigneeOf = (assigneeId: string | null) =>
    members.find((member) => member.id === assigneeId) ?? null;
  const remove = (choreId: string) => runChange(queryClient, choreChanges.remove, choreId);

  return {
    add: (input) =>
      startChange(queryClient, choreChanges.add, {
        ...input,
        id: crypto.randomUUID(),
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

/** Only what's different from the chore, so an edit doesn't undo a housemate's change to the rest */
function changedFields(chore: Chore, input: ChoreInput): Partial<ChoreInput> {
  const changes: Partial<ChoreInput> = {};
  if (input.name !== chore.name) changes.name = input.name;
  if (input.dueOn !== chore.dueOn) changes.dueOn = input.dueOn;
  if (input.assigneeId !== (chore.assignee?.id ?? null)) changes.assigneeId = input.assigneeId;
  return { ...changes, ...repeatChange(chore, input) };
}
