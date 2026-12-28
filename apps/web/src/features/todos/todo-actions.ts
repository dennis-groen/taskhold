// What a person can do to a to-do right now, what each would do to it, and what the toast says after.
// The schedule rules come from the API (@taskhold/api/chore-schedule), as for chores; the sheet, the
// commands and the changes all ask here, so they agree. A to-do saved on the device by an app from
// before they repeated has none of the new fields, so a missing one reads as none.
import {
  canPutOff,
  lastOfTodo,
  markDone,
  movedSince,
  reopens,
  skip,
  type ChoreSchedule,
} from "@taskhold/api/chore-schedule";

import { localDate, nextDue } from "@/lib/dates.ts";
import { ruleOf, type RepeatInput } from "@/lib/repeat-rules.ts";

import type { Todo } from "./todos.api.ts";

/** What each action would do if tapped on `today`; null where it isn't offered */
export type TodoActions = {
  /** When a repeating to-do is due after a tick. Null for a one-off, or one ticked today already */
  complete: { dueOn: string } | null;
  /** When it's due after skipping. Null for a one-off, or one skipped today already */
  skip: { dueOn: string } | null;
  /** Tomorrow, when it's due today or late; null otherwise */
  putOff: { dueOn: string } | null;
};

export type TodoAction = keyof TodoActions;

export function todoActions(todo: Todo, today: string): TodoActions {
  const schedule = scheduleOf(todo);
  const day = Temporal.PlainDate.from(today);
  const since = movedSince(memoryOf(todo), day);
  const done = schedule.repeat && !since ? markDone(schedule, day) : null;
  const skipped = since ? null : skip(schedule, day);
  return {
    complete: done?.kind === "done" && done.dueOn ? { dueOn: done.dueOn.toString() } : null,
    skip: skipped?.kind === "moved" ? { dueOn: skipped.dueOn.toString() } : null,
    putOff: canPutOff(schedule, day) ? { dueOn: day.add({ days: 1 }).toString() } : null,
  };
}

function scheduleOf(todo: Todo): ChoreSchedule {
  return {
    repeat: todo.repeat ? ruleOf(todo.repeat) : null,
    dueOn: todo.dueOn === null ? null : Temporal.PlainDate.from(todo.dueOn),
    last: todo.repeat ? lastOfTodo(memoryOf(todo)) : doneFor(todo),
  };
}

/** Its latest tick or skip and the day it was last done, as the schedule rules read them */
function memoryOf({ lastMove, lastDoneOn }: Todo) {
  return {
    lastMove: lastMove
      ? { on: Temporal.PlainDate.from(lastMove.on), skipped: lastMove.skipped }
      : null,
    lastDoneOn: lastDoneOn ? Temporal.PlainDate.from(lastDoneOn) : null,
  };
}

/** A one-off to-do is done for good */
function doneFor({ doneAt }: Todo): ChoreSchedule["last"] {
  return doneAt === null
    ? null
    : { on: Temporal.PlainDate.from(localDate(doneAt)), skipped: false };
}

/** Whether saving `repeat` would forget when it was last done, and the Undo of its latest tick */
export function forgetsLastDone(todo: Todo, repeat: RepeatInput | null): boolean {
  return Boolean(todo.repeat && !repeat && (todo.lastDoneOn || todo.lastMove));
}

/** The repeating to-do after a tick on `today`; the same one when that changes nothing */
export function completed(todo: Todo, today: string): Todo {
  const next = todoActions(todo, today).complete;
  return next ? { ...moved(todo, today, false), dueOn: next.dueOn, lastDoneOn: today } : todo;
}

/** The repeating to-do after skipping it on `today`; the same one when that changes nothing */
export function skippedOver(todo: Todo, today: string): Todo {
  const next = todoActions(todo, today).skip;
  return next ? { ...moved(todo, today, true), dueOn: next.dueOn } : todo;
}

/** With a tick or skip on `today` remembered, and what it's about to change */
function moved(todo: Todo, today: string, bySkip: boolean): Todo {
  if (todo.dueOn === null) return todo;
  const at = Temporal.Now.instant().toString();
  const { dueOn, lastDoneOn } = todo;
  return { ...todo, lastMove: { on: today, at, skipped: bySkip, dueOn, lastDoneOn } };
}

/** The to-do with its latest tick or skip taken back */
export function takenBack(todo: Todo): Todo {
  if (!todo.lastMove) return todo;
  const { dueOn, lastDoneOn } = todo.lastMove;
  return { ...todo, dueOn, lastDoneOn, lastMove: null };
}

/**
 * What a new rule or due date leaves of its latest tick or skip: no Undo, and one made due by the
 * day it was ticked wasn't done then after all
 */
export function forgetsMove(todo: Todo, dueOn: string | null): Partial<Todo> {
  const { lastMove } = memoryOf(todo);
  const open = reopens(lastMove, dueOn === null ? null : Temporal.PlainDate.from(dueOn));
  return { lastMove: null, ...(open && { lastDoneOn: todo.lastMove?.lastDoneOn ?? null }) };
}

/** What the toast after `action` on `todo` says, or null when the action changes nothing */
export function todoToast(
  todo: Todo,
  action: TodoAction,
  today: string,
): { message: string; detail?: string } | null {
  const would = todoActions(todo, today)[action];
  if (!would) return null;
  if (action === "putOff") return { message: `${todo.name} moved to tomorrow` };
  return {
    message: `${todo.name} ${action === "skip" ? "skipped" : "is done"}`,
    detail: nextDue(would.dueOn, today),
  };
}
