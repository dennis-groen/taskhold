import { lateMove } from "@taskhold/api/chore-moves";
import { isDone } from "@taskhold/api/chore-schedule";

import { defineChange } from "../../lib/offline-changes.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";
import { anchored } from "../../lib/repeat-rules.ts";
import { platform } from "../../lib/platform.ts";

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
  type CreateChore,
} from "./chores.api.ts";
import { choresQuery } from "./chores.queries.ts";

type NewEntry = { entryId?: string; lastOn?: string | null };
export type CompleteChore = NewEntry & { choreId: string; on: string; by: PersonSummary };
export type SkipChore = NewEntry & { choreId: string; today: string; by: PersonSummary };
export type MoveChore = {
  choreId: string;
  dueOn: string | null;
  ifDueOn?: string;
  ifLastOn?: string | null;
};
export type TakeBackChore = { choreId: string; entryId: string };

type Assignee = NonNullable<Chore["assignee"]>;

export type NewChore = CreateChore & { assignee: Assignee | null };
export type EditChore = {
  choreId: string;
  changes: Partial<ChoreInput>;
  assignee?: Assignee | null;
};

const theChores = () => choresQuery().queryKey;

const repeatable = { idempotent: true, ordered: true, target: theChores };

const MOVE_FAILED = "Couldn't move that. Check your connection and try again.";
const UNDO_FAILED = "Couldn't undo that. Try again.";

const find = (chores: Chore[] | undefined, id: string) => chores?.find((chore) => chore.id === id);

const nameOf = (chores: Chore[] | undefined, id: string) => find(chores, id)?.name ?? "a chore";

const replaced = (list: Chore[], id: string, by: (chore: Chore) => Chore) =>
  list.map((chore) => (chore.id === id ? by(chore) : chore));

function withDetail(list: Chore[], detail: ChoreDetail): Chore[] {
  const { history: _history, ...chore } = detail;
  return replaced(list, chore.id, () => chore);
}

function withDueOn(list: Chore[], { choreId, dueOn, ifDueOn, ifLastOn }: MoveChore): Chore[] {
  const seen = {
    ifDueOn: ifDueOn === undefined ? undefined : Temporal.PlainDate.from(ifDueOn),
    ifLastOn: ifLastOn ? Temporal.PlainDate.from(ifLastOn) : null,
  };
  return replaced(list, choreId, (item) =>
    lateMove(choreStateOf(item), seen) ? item : { ...item, dueOn },
  );
}

const undoing = { ...repeatable, settle: withDetail, failure: UNDO_FAILED };
const takeBack = defineChange("chores", "take-back", {
  ...undoing,
  send: ({ choreId, entryId }: TakeBackChore) => undoCompletion(choreId, entryId),
  describe: ({ choreId }, chores) => `Took back ${nameOf(chores, choreId)}`,
});

const moving = {
  ...repeatable,
  send: ({ choreId, ...move }: MoveChore) => updateChore(choreId, move),
  apply: withDueOn,
};

const moveDueDate = defineChange("chores", "due-date", { ...moving, failure: UNDO_FAILED });

export const choreChanges = {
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
      vars: ({ choreId, on, entryId }, before) => {
        const chore = find(before, choreId);
        return entryId && chore && choreActions(chore, on).markDone ? { choreId, entryId } : null;
      },
    },
  }),

  takeBack,

  undo: defineChange("chores", "undo", {
    ...undoing,
    idempotent: false,
    send: (choreId: string) => undoCompletion(choreId),
  }),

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

  add: defineChange("chores", "add", {
    ...repeatable,
    send: ({ assignee: _assignee, ...input }: NewChore) => createChore(input),
    describe: ({ name }) => `Added ${name}`,
    apply: (list, { id, name, notes = null, repeat, dueOn, assignee }) => [
      ...list,
      {
        id,
        name,
        notes,
        repeat: anchored(repeat, dueOn),
        dueOn,
        assignee,
        lastCompletion: null,
        done: false,
        held: false,
        heldFrom: null,
      },
    ],
  }),

  edit: defineChange("chores", "edit", {
    ...repeatable,
    send: ({ choreId, changes }: EditChore) => updateChore(choreId, changes),
    describe: ({ choreId }, chores) => `Changed ${nameOf(chores, choreId)}`,
    apply: (list, edit) => replaced(list, edit.choreId, (item) => edited(item, edit)),
    settle: withDetail,
    failure: "Couldn't save the chore. Check your connection and try again.",
  }),

  remove: defineChange("chores", "remove", {
    ...repeatable,
    send: (choreId: string) => deleteChore(choreId),
    describe: () => "Deleted a chore",
    apply: (list, choreId) => list.filter((item) => item.id !== choreId),
  }),

  clearDone: defineChange("chores", "clear-done", {
    ...repeatable,
    send: (_vars: null) => clearDoneChores(),
    describe: () => "Cleared done chores",
    apply: (list) => list.filter((item) => !item.done),
  }),
};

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

function stillHeld(chore: Chore, next: string | null): Pick<Chore, "held" | "heldFrom"> {
  const held = next !== null && chore.held && next === chore.dueOn;
  return held ? { held, heldFrom: chore.heldFrom } : { held: false, heldFrom: null };
}

function edited(chore: Chore, { changes, assignee }: EditChore): Chore {
  const { assigneeId, repeat, ...fields } = changes;
  const next: Chore = {
    ...chore,
    ...fields,
    ...(repeat !== undefined && { repeat: anchored(repeat, fields.dueOn ?? chore.dueOn) }),
    ...(assigneeId !== undefined && { assignee: assignee ?? null }),
  };
  if (chore.repeat !== null && next.repeat === null) next.lastCompletion = null;
  return { ...next, done: isDone(scheduleOf(next)) };
}

function shownEntry(
  person: PersonSummary,
  on: string,
  wasSkipped: boolean,
  id: string = platform().newId(),
): Chore["lastCompletion"] {
  return {
    id,
    completedBy: person,
    completedOn: on,
    skipped: wasSkipped,
    createdAt: Temporal.Now.instant().toString(),
  };
}
