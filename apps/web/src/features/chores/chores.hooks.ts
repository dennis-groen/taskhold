import { useQuery, useSuspenseQuery } from "@tanstack/react-query";

import { dueGroup, today } from "@/lib/dates.ts";
import { useChange } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";
import { actionToast, choreActions, type ChoreAction } from "./chore-actions.ts";
import { sameRepeat } from "./chore-dates.ts";
import { deleteAfterUndo, useWithoutHeld } from "./chore-delete-hold.ts";
import { choreChanges, markedDone } from "./chores.changes.ts";
import { choresQuery } from "./chores.queries.ts";

/** The household's chores, waiting for them to load */
export function useChores(): Chore[] {
  const { data: all } = useSuspenseQuery(choresQuery());
  return useWithoutHeld(all);
}

/**
 * Doing a chore: marking it done, skipping it this time, putting it off to tomorrow, and taking
 * the newest of those back. Each shows on screen straight away and offers Undo with a toast that
 * says when it's next due (chore-actions.ts decides what each does and what the toast says).
 * `on` is today on this device, as the caller showed the chore.
 */
export function useChoreActions(viewer: PersonSummary) {
  const complete = useChange(choreChanges.complete);
  const skipChange = useChange(choreChanges.skip);
  const putOffChange = useChange(choreChanges.putOff);
  const undo = useChange(choreChanges.undo);
  // Only what the list shows about a person, since a change is saved on the device
  const by = { id: viewer.id, name: viewer.name };

  return {
    /**
     * Marks the chore done on `on` (today on this device) and returns it as it is now. `onUndo`
     * runs if it's taken back.
     */
    markDone: (chore: Chore, on: string, onUndo?: () => void) => {
      complete.run({ choreId: chore.id, on, by }, offer(chore, "markDone", on, onUndo));
      return markedDone(chore, by, on);
    },
    /** Moves a repeating chore one repeat on, and says so in its history */
    skip: (chore: Chore, on: string) => {
      skipChange.run({ choreId: chore.id, today: on, by }, offer(chore, "skip", on));
    },
    /** Moves the chore to tomorrow; nothing goes in its history */
    putOff: (chore: Chore, on: string) => {
      const moved = choreActions(chore, on).putOff;
      if (!moved) return;
      putOffChange.run({ choreId: chore.id, dueOn: moved.dueOn }, offer(chore, "putOff", on));
    },
    /** Takes back the newest entry in the chore's history */
    undo: (choreId: string) => undo.run(choreId),
  };
}

/** The Undo toast for `action`, with `onUndo` run first when it's taken back */
function offer(chore: Chore, action: ChoreAction, on: string, onUndo?: () => void) {
  const toast = actionToast(chore, action, on);
  return toast ? { ...toast, onUndo } : undefined;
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

type Assignee = NonNullable<Chore["assignee"]>;

/** Who `assigneeId` is among the household's members, for showing it before the API answers */
const assigneeOf = (assigneeId: string | null, members: Assignee[]) =>
  members.find((member) => member.id === assigneeId) ?? null;

/**
 * Making, changing and removing chores. They show on screen straight away, wait for a connection,
 * and survive a restart (see chores.changes.ts). `members` is who a chore can be assigned to.
 */
export function useManageChores(members: Assignee[]) {
  const add = useChange(choreChanges.add);
  const edit = useChange(choreChanges.edit);
  const remove = useChange(choreChanges.remove);

  return {
    add: (input: ChoreInput) =>
      add.run({
        ...input,
        id: crypto.randomUUID(),
        assignee: assigneeOf(input.assigneeId, members),
      }),
    /**
     * Shows the edit straight away and sends it once there is a connection, so the sheet can close
     * at once. A failure rolls back with a notice.
     */
    save: (chore: Chore, input: ChoreInput) => {
      const changes = changedFields(chore, input);
      if (Object.keys(changes).length === 0) return;
      edit.run({
        choreId: chore.id,
        changes,
        assignee: assigneeOf(input.assigneeId, members),
      });
    },
    /** Takes the chore off the screen and offers Undo; it's deleted once that closes */
    remove: (chore: Chore) =>
      deleteAfterUndo([chore.id], `${chore.name} deleted`, () => remove.runAsync(chore.id)),
    /**
     * Deletes the done chores on screen, one by one rather than with the API's clear-done, so a
     * chore a housemate marks done during the Undo window isn't swept up without its own Undo
     */
    clearDone: (done: readonly Chore[]) => {
      const ids = done.map((chore) => chore.id);
      deleteAfterUndo(
        ids,
        done.length === 1 ? "1 chore cleared" : `${done.length} chores cleared`,
        () => Promise.all(ids.map((id) => remove.runAsync(id))),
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
  // A fixed rule moved to another of its days starts its rhythm there, so it's sent again to be
  // anchored anew. Putting a chore off moves only its date, and keeps the anchor.
  const movedFixed = input.repeat?.kind === "fixed" && changes.dueOn !== undefined;
  if (!sameRepeat(input.repeat, chore.repeat) || movedFixed) changes.repeat = input.repeat;
  return changes;
}
