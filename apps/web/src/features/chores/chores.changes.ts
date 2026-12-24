// Every change to the household's chores: marking done, putting off and taking either back, and
// adding, editing, deleting and clearing them (see lib/offline-changes.ts).
// Everything a change needs travels in its variables, which are saved with it on the device; their
// shape is part of what a phone may still have waiting, so change it only with care. (A repeat rule
// waiting from before fixed repeats has no `kind`; `anchored` reads it as rolling, as the API does.)
//
// All of them are ordered, so an undo can't reach the API before what it undoes.
import { isDone } from "@taskhold/api/chore-schedule";

import { defineChange } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { choreActions } from "./chore-actions.ts";
import { anchored, scheduleOf } from "./chore-dates.ts";
import {
  clearDoneChores,
  completeChore,
  createChore,
  deleteChore,
  skipChore,
  undoCompletion,
  updateChore,
  type Chore,
  type ChoreDetail,
  type ChoreInput,
} from "./chores.api.ts";
import { choresQuery } from "./chores.queries.ts";

/**
 * `completionId` is the app's own id for the history entry this makes, so a retry makes one and Undo
 * names it. Changes saved by older apps lack it.
 */
export type CompleteChore = {
  choreId: string;
  on: string;
  by: PersonSummary;
  completionId?: string;
};
/** `by` is only for showing the skip before the API answers; changes saved before it lack it */
export type SkipChore = {
  choreId: string;
  today: string;
  by: PersonSummary;
  completionId?: string;
};
/** One entry in a chore's history */
export type HistoryEntry = { choreId: string; completionId: string };
export type MoveChore = { choreId: string; dueOn: string | null };

type Assignee = NonNullable<Chore["assignee"]>;

/** A new chore: the app picks the id; `assignee` is only for showing it before the API answers */
export type NewChore = ChoreInput & { id: string; assignee: Assignee | null };
/** `changes` holds only the fields the person changed; `assignee` is who `changes.assigneeId` is */
export type EditChore = {
  choreId: string;
  changes: Partial<ChoreInput>;
  assignee?: Assignee | null;
};

const theChores = () => choresQuery().queryKey;

const MOVE_FAILED = "Couldn't move that. Check your connection and try again.";
const UNDO_FAILED = "Couldn't undo that. Try again.";

/** Puts a chore as the API returned it in the list, without its history */
function withDetail(list: Chore[], detail: ChoreDetail): Chore[] {
  const { history: _history, ...chore } = detail;
  return list.map((item) => (item.id === chore.id ? chore : item));
}

function withDueOn(list: Chore[], { choreId, dueOn }: MoveChore): Chore[] {
  return list.map((item) => (item.id === choreId ? { ...item, dueOn } : item));
}

// Not shown before it's saved: only the API knows the due date to go back to (it's in the history
// entry the undo removes). It names the entry, so sending it twice takes back one, and never one a
// housemate made since.
const takeBack = defineChange("chores", "take-back", {
  idempotent: true,
  ordered: true,
  send: ({ choreId, completionId }: HistoryEntry) => undoCompletion(choreId, completionId),
  target: theChores,
  settle: withDetail,
  failure: UNDO_FAILED,
});

/** What takes back the entry a completion or skip made */
const itsEntry = ({ choreId, completionId }: { choreId: string; completionId?: string }) =>
  completionId === undefined ? null : { choreId, completionId };

// No longer run: takeBack names the entry, and this takes back whichever is newest by the time it
// arrives. Kept registered so one still waiting on someone's phone from an older version replays.
const undo = defineChange("chores", "undo", {
  idempotent: false,
  ordered: true,
  send: (choreId: string) => undoCompletion(choreId),
  target: theChores,
  settle: withDetail,
  failure: UNDO_FAILED,
});

// Puts back the due date a chore had before it was put off. Not kept in its history.
const moveDueDate = defineChange("chores", "due-date", {
  idempotent: true,
  ordered: true,
  send: ({ choreId, dueOn }: MoveChore) => updateChore(choreId, { dueOn }),
  target: theChores,
  apply: withDueOn,
  failure: UNDO_FAILED,
});

export const choreChanges = {
  // The API ignores a second completion on the same day
  complete: defineChange("chores", "complete", {
    idempotent: true,
    ordered: true,
    send: ({ choreId, on, completionId }: CompleteChore) =>
      completeChore(choreId, on, completionId),
    target: theChores,
    describe: ({ choreId }, chores) =>
      `Marked ${chores?.find((chore) => chore.id === choreId)?.name ?? "a chore"} done`,
    apply: (list, { choreId, on, by, completionId }) =>
      list.map((item) => (item.id === choreId ? markedDone(item, by, on, completionId) : item)),
    failure: "Couldn't mark that done. Check your connection and try again.",
    undo: {
      by: takeBack,
      // Already done: the tap changed nothing, so there's nothing to take back
      vars: (vars, before) => {
        const chore = before?.find((item) => item.id === vars.choreId);
        return chore && markedDone(chore, vars.by, vars.on) !== chore ? itsEntry(vars) : null;
      },
    },
  }),

  takeBack,
  undo,

  // The API ignores a second skip on the same day
  skip: defineChange("chores", "skip", {
    idempotent: true,
    ordered: true,
    send: ({ choreId, today, completionId }: SkipChore) => skipChore(choreId, today, completionId),
    target: theChores,
    describe: ({ choreId }, chores) =>
      `Skipped ${chores?.find((chore) => chore.id === choreId)?.name ?? "a chore"}`,
    apply: (list, { choreId, today, by, completionId }) =>
      list.map((item) => (item.id === choreId ? skipped(item, by, today, completionId) : item)),
    settle: withDetail,
    failure: MOVE_FAILED,
    undo: { by: takeBack, vars: itsEntry },
  }),

  // Moves the date and nothing else
  putOff: defineChange("chores", "put-off", {
    idempotent: true,
    ordered: true,
    send: ({ choreId, dueOn }: MoveChore) => updateChore(choreId, { dueOn }),
    target: theChores,
    describe: ({ choreId }, chores) =>
      `Put off ${chores?.find((chore) => chore.id === choreId)?.name ?? "a chore"}`,
    apply: withDueOn,
    failure: MOVE_FAILED,
    undo: {
      by: moveDueDate,
      vars: ({ choreId }, before) => {
        const chore = before?.find((item) => item.id === choreId);
        return chore ? { choreId, dueOn: chore.dueOn } : null;
      },
    },
  }),

  moveDueDate,

  // The id comes from the app, so the API ignores a second copy
  add: defineChange("chores", "add", {
    idempotent: true,
    ordered: true,
    send: ({ id, name, repeat, dueOn, assigneeId }: NewChore) =>
      createChore({ id, name, repeat, dueOn, assigneeId }),
    target: theChores,
    describe: ({ name }) => `Added ${name}`,
    apply: (list, { id, name, repeat, dueOn, assignee }) => [
      ...list,
      {
        id,
        name,
        repeat: anchored(repeat, dueOn),
        dueOn,
        assignee,
        lastCompletion: null,
        done: false,
        // Time away holds it only once the API says so, after the add is saved
        held: false,
        heldFrom: null,
      },
    ],
  }),

  // Sends only the fields that changed, so a housemate's edit to another one stays. The sheet
  // closes straight away, so a failure rolls back with a notice.
  edit: defineChange("chores", "edit", {
    idempotent: true,
    ordered: true,
    send: ({ choreId, changes }: EditChore) => updateChore(choreId, changes),
    target: theChores,
    describe: ({ choreId }, chores) =>
      `Changed ${chores?.find((chore) => chore.id === choreId)?.name ?? "a chore"}`,
    apply: (list, edit) =>
      list.map((item) => (item.id === edit.choreId ? edited(item, edit) : item)),
    settle: withDetail,
    failure: "Couldn't save the chore. Check your connection and try again.",
  }),

  // A second delete does the same as the first, so this is kept across a restart
  remove: defineChange("chores", "remove", {
    idempotent: true,
    ordered: true,
    send: (choreId: string) => deleteChore(choreId),
    target: theChores,
    describe: () => "Deleted a chore",
    apply: (list, choreId) => list.filter((item) => item.id !== choreId),
  }),

  // No longer run: Clear done now deletes each chore it shows (chore-commands.ts). Kept registered
  // so a Clear done still waiting on someone's phone from an older version replays.
  clearDone: defineChange("chores", "clear-done", {
    idempotent: true,
    ordered: true,
    send: (_vars: null) => clearDoneChores(),
    target: theChores,
    describe: () => "Cleared done chores",
    apply: (list) => list.filter((item) => !item.done),
  }),
};

/** The chore after `person` marks it done on `on`, by the API's own rules */
export function markedDone(
  chore: Chore,
  person: PersonSummary,
  on: string,
  completionId?: string,
): Chore {
  const done = choreActions(chore, on).markDone;
  if (!done) return chore;
  return {
    ...chore,
    dueOn: done.dueOn,
    done: chore.repeat === null,
    lastCompletion: shownEntry(person, on, false, completionId),
    ...stillHeld(chore, done.dueOn),
  };
}

/** The chore after `person` skips it on `on`, by the API's own rules */
function skipped(chore: Chore, person: PersonSummary, on: string, completionId?: string): Chore {
  const moved = choreActions(chore, on).skip;
  if (!moved) return chore;
  return {
    ...chore,
    dueOn: moved.dueOn,
    lastCompletion: shownEntry(person, on, true, completionId),
    ...stillHeld(chore, moved.dueOn),
  };
}

/** Whether the same time away holds the chore's next date, as the API will say after a refetch */
function stillHeld(chore: Chore, next: string | null): Pick<Chore, "held" | "heldFrom"> {
  // choreActions already moved a held next date to the day home, the day the chore is shown on
  const held = next !== null && chore.held && next === chore.dueOn;
  return held ? { held, heldFrom: chore.heldFrom } : { held: false, heldFrom: null };
}

/** The chore after an edit, by the API's own rules: a chore that stops repeating starts over */
function edited(chore: Chore, { changes, assignee }: EditChore): Chore {
  const { assigneeId, repeat, ...fields } = changes;
  const next: Chore = {
    ...chore,
    ...fields,
    // A fixed rule is anchored on the due date it's set with, as the API does
    ...(repeat !== undefined && { repeat: anchored(repeat, fields.dueOn ?? chore.dueOn) }),
    ...(assigneeId !== undefined && { assignee: assignee ?? null }),
  };
  // Its history goes when it stops repeating (the API clears it), so it's not done
  if (chore.repeat !== null && next.repeat === null) next.lastCompletion = null;
  return { ...next, done: isDone(scheduleOf(next)) };
}

/** A history entry to show until the API's own arrives, under the id it will have there */
function shownEntry(
  person: PersonSummary,
  on: string,
  wasSkipped: boolean,
  completionId: string = crypto.randomUUID(),
): Chore["lastCompletion"] {
  return {
    id: completionId,
    completedBy: person,
    completedOn: on,
    skipped: wasSkipped,
    createdAt: Temporal.Now.instant().toString(),
  };
}
