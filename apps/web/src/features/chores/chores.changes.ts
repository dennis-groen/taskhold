// Every change to the household's chores: marking done, putting off and taking either back, and
// adding, editing, deleting and clearing them (see lib/offline-changes.ts).
// Everything a change needs travels in its variables, which are saved with it on the device; their
// shape is part of what a phone may still have waiting, so change it only with care. (A repeat rule
// waiting from before fixed repeats has no `kind`; `anchored` reads it as rolling, as the API does.)
//
// All of them are ordered, so an undo can't reach the API before what it undoes.
import { lateMove } from "@taskhold/api/chore-moves";
import { isDone } from "@taskhold/api/chore-schedule";

import { defineChange } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";
import { anchored } from "@/lib/repeat-rules.ts";

import { choreActions, choreStateOf } from "./chore-actions.ts";
import { scheduleOf } from "./chore-dates.ts";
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
 * The id the app gives the history entry a tick or skip makes, for Undo to name, and the day of the
 * newest one it showed then. Changes saved before these lack them.
 */
type NewEntry = { entryId?: string; lastOn?: string | null };
export type CompleteChore = NewEntry & { choreId: string; on: string; by: PersonSummary };
/** `by` is only for showing the skip before the API answers; changes saved before it lack it */
export type SkipChore = NewEntry & { choreId: string; today: string; by: PersonSummary };
/**
 * Moving its due date, only while the chore is as it was seen: due on `ifDueOn`, and last done or
 * skipped on `ifLastOn`. Changes saved before these lack them, and always move it.
 */
export type MoveChore = {
  choreId: string;
  dueOn: string | null;
  ifDueOn?: string;
  ifLastOn?: string | null;
};
/** Taking back one completion or skip */
export type TakeBackChore = { choreId: string; entryId: string };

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

/** For a change that does the same when it's sent twice, so it's kept across a restart */
const repeatable = { idempotent: true, ordered: true, target: theChores };

const MOVE_FAILED = "Couldn't move that. Check your connection and try again.";
const UNDO_FAILED = "Couldn't undo that. Try again.";

const find = (chores: Chore[] | undefined, id: string) => chores?.find((chore) => chore.id === id);

/** What a waiting change calls the chore it's about */
const nameOf = (chores: Chore[] | undefined, id: string) => find(chores, id)?.name ?? "a chore";

const replaced = (list: Chore[], id: string, by: (chore: Chore) => Chore) =>
  list.map((chore) => (chore.id === id ? by(chore) : chore));

/** Puts a chore as the API returned it in the list, without its history */
function withDetail(list: Chore[], detail: ChoreDetail): Chore[] {
  const { history: _history, ...chore } = detail;
  return replaced(list, chore.id, () => chore);
}

/** The chore with its date moved, unless it moved on since the put-off or its Undo was made */
function withDueOn(list: Chore[], { choreId, dueOn, ifDueOn, ifLastOn }: MoveChore): Chore[] {
  const seen = {
    ifDueOn: ifDueOn === undefined ? undefined : Temporal.PlainDate.from(ifDueOn),
    ifLastOn: ifLastOn ? Temporal.PlainDate.from(ifLastOn) : null,
  };
  return replaced(list, choreId, (item) =>
    lateMove(choreStateOf(item), seen) ? item : { ...item, dueOn },
  );
}

// Not shown before it's saved: only the API knows the due date to go back to (it's in the history
// entry the undo removes). It names the entry, so a housemate's later one stays, and a second does
// nothing.
const undoing = { ...repeatable, settle: withDetail, failure: UNDO_FAILED };
const takeBack = defineChange("chores", "take-back", {
  ...undoing,
  send: ({ choreId, entryId }: TakeBackChore) => undoCompletion(choreId, entryId),
  describe: ({ choreId }, chores) => `Took back ${nameOf(chores, choreId)}`,
});

/** Moving the date and nothing else, which its history doesn't keep */
const moving = {
  ...repeatable,
  send: ({ choreId, ...move }: MoveChore) => updateChore(choreId, move),
  apply: withDueOn,
};

// Puts back the due date a chore had before it was put off
const moveDueDate = defineChange("chores", "due-date", { ...moving, failure: UNDO_FAILED });

export const choreChanges = {
  // The API ignores a second completion on the same day
  complete: defineChange("chores", "complete", {
    ...repeatable,
    send: ({ choreId, on, entryId, lastOn }: CompleteChore) =>
      completeChore(choreId, { today: on, entryId, lastOn }),
    describe: ({ choreId }, chores) => `Marked ${nameOf(chores, choreId)} done`,
    apply: (list, { choreId, on, by, entryId }) =>
      replaced(list, choreId, (item) => markedDone(item, by, on, entryId)),
    failure: "Couldn't mark that done. Check your connection and try again.",
    undo: {
      by: takeBack,
      // Already done: the tap changed nothing, so Undo would take back the earlier time
      vars: ({ choreId, on, entryId }, before) => {
        const chore = find(before, choreId);
        return entryId && chore && choreActions(chore, on).markDone ? { choreId, entryId } : null;
      },
    },
  }),

  takeBack,

  // No longer run: Undo now says which entry it takes back (takeBack). Kept registered so one still
  // waiting on someone's phone from an older version replays. A second would take back an earlier one.
  undo: defineChange("chores", "undo", {
    ...undoing,
    idempotent: false,
    send: (choreId: string) => undoCompletion(choreId),
  }),

  // The API ignores a second skip on the same day
  skip: defineChange("chores", "skip", {
    ...repeatable,
    send: ({ choreId, today, entryId, lastOn }: SkipChore) =>
      skipChore(choreId, { today, entryId, lastOn }),
    describe: ({ choreId }, chores) => `Skipped ${nameOf(chores, choreId)}`,
    apply: (list, { choreId, today, by, entryId }) =>
      replaced(list, choreId, (item) => skipped(item, by, today, entryId)),
    settle: withDetail,
    failure: MOVE_FAILED,
    undo: {
      by: takeBack,
      vars: ({ choreId, entryId }) => (entryId ? { choreId, entryId } : null),
    },
  }),

  // One that waited offline while someone did the chore does nothing
  putOff: defineChange("chores", "put-off", {
    ...moving,
    describe: ({ choreId }, chores) => `Put off ${nameOf(chores, choreId)}`,
    failure: MOVE_FAILED,
    undo: {
      by: moveDueDate,
      vars: ({ choreId, dueOn, ifLastOn }, before) => {
        const chore = find(before, choreId);
        return chore && dueOn ? { choreId, dueOn: chore.dueOn, ifDueOn: dueOn, ifLastOn } : null;
      },
    },
  }),

  moveDueDate,

  // The id comes from the app, so the API ignores a second copy
  add: defineChange("chores", "add", {
    ...repeatable,
    send: ({ id, name, repeat, dueOn, assigneeId }: NewChore) =>
      createChore({ id, name, repeat, dueOn, assigneeId }),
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
    ...repeatable,
    send: ({ choreId, changes }: EditChore) => updateChore(choreId, changes),
    describe: ({ choreId }, chores) => `Changed ${nameOf(chores, choreId)}`,
    apply: (list, edit) => replaced(list, edit.choreId, (item) => edited(item, edit)),
    settle: withDetail,
    failure: "Couldn't save the chore. Check your connection and try again.",
  }),

  // A second delete does the same as the first, so this is kept across a restart
  remove: defineChange("chores", "remove", {
    ...repeatable,
    send: (choreId: string) => deleteChore(choreId),
    describe: () => "Deleted a chore",
    apply: (list, choreId) => list.filter((item) => item.id !== choreId),
  }),

  // No longer run: Clear done now deletes each chore it shows (chore-commands.ts). Kept registered
  // so a Clear done still waiting on someone's phone from an older version replays.
  clearDone: defineChange("chores", "clear-done", {
    ...repeatable,
    send: (_vars: null) => clearDoneChores(),
    describe: () => "Cleared done chores",
    apply: (list) => list.filter((item) => !item.done),
  }),
};

/** The chore after `person` marks it done on `on`, by the API's own rules */
export function markedDone(
  chore: Chore,
  person: PersonSummary,
  on: string,
  entryId?: string,
): Chore {
  const done = choreActions(chore, on).markDone;
  if (!done) return chore;
  return {
    ...chore,
    dueOn: done.dueOn,
    done: chore.repeat === null,
    lastCompletion: shownEntry(person, on, false, entryId),
    ...stillHeld(chore, done.dueOn),
  };
}

/** The chore after `person` skips it on `on`, by the API's own rules */
function skipped(chore: Chore, person: PersonSummary, on: string, entryId?: string): Chore {
  const moved = choreActions(chore, on).skip;
  if (!moved) return chore;
  return {
    ...chore,
    dueOn: moved.dueOn,
    lastCompletion: shownEntry(person, on, true, entryId),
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

/** A history entry to show until the API's own arrives */
function shownEntry(
  person: PersonSummary,
  on: string,
  wasSkipped: boolean,
  id: string = crypto.randomUUID(),
): Chore["lastCompletion"] {
  return {
    id,
    completedBy: person,
    completedOn: on,
    skipped: wasSkipped,
    createdAt: Temporal.Now.instant().toString(),
  };
}
