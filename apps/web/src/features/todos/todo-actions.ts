// What a person can do to a to-do right now, what each would do to it, and what the toast says after.
// The rules come from the API (@taskhold/api/todo-moves), which applies the same ones when it saves,
// so what shows before it answers is what it will answer with. This file only turns a `Todo` into
// what they take and back; the sheet, the commands and the changes all ask here, so they agree. A
// to-do saved on the device by an app from before they repeated has none of the new fields, so a
// missing one reads as none.
import {
  actionsOn,
  edit,
  skipTime,
  takeBack,
  tick,
  type TodoState,
} from "@taskhold/api/todo-moves";

import { nextDue, today as todayHere } from "@/lib/dates.ts";
import { anchored, ruleOf, type RepeatInput } from "@/lib/repeat-rules.ts";

import type { Todo, TodoInput } from "./todos.api.ts";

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
  const { complete, skip, putOff } = actionsOn(stateOf(todo), Temporal.PlainDate.from(today));
  return { complete: offered(complete), skip: offered(skip), putOff: offered(putOff) };
}

const offered = (dueOn: Temporal.PlainDate | null) => dueOn && { dueOn: dueOn.toString() };

/** Whether saving `repeat` would forget when it was last done, and the Undo of its latest tick */
export function forgetsLastDone(todo: Todo, repeat: RepeatInput | null): boolean {
  return Boolean(todo.repeat && !repeat && (todo.lastDoneOn || todo.lastMove));
}

/** The to-do after a tick on `today`; the same one when that changes nothing */
export function completed(todo: Todo, today: string): Todo {
  return todoOf(todo, tick(stateOf(todo), Temporal.PlainDate.from(today), Temporal.Now.instant()));
}

/** The repeating to-do after skipping it on `today`; the same one when that changes nothing */
export function skippedOver(todo: Todo, today: string): Todo {
  const skipped = skipTime(stateOf(todo), Temporal.PlainDate.from(today), Temporal.Now.instant());
  return todoOf(todo, skipped.kind === "moved" ? skipped.todo : null);
}

/** The to-do with its tick or skip made `on` that day taken back; the same one when it's not the latest */
export function takenBack(todo: Todo, move: { on: string; skipped: boolean }): Todo {
  return todoOf(todo, takeBack(stateOf(todo), { ...move, on: Temporal.PlainDate.from(move.on) }));
}

/** What an edit changes, as it's sent. `ifDueOn`: only while that's its due date. */
export type TodoEdit = Partial<TodoInput> & { done?: boolean; ifDueOn?: string };

/** The to-do after an edit; the same one when a put-off, or its Undo, came too late */
export function edited(todo: Todo, { repeat, done, ifDueOn, ...fields }: TodoEdit): Todo {
  const { dueOn, ...named } = fields;
  // A fixed rule is anchored on the due date it's set with, as the API does
  const rule = repeat === undefined ? undefined : anchored(repeat, dueOn ?? todo.dueOn ?? null);
  const changes = {
    repeat: rule && ruleOf(rule),
    dueOn: dueOn === undefined ? undefined : dayOf(dueOn),
    done,
    ifDueOn: ifDueOn === undefined ? undefined : Temporal.PlainDate.from(ifDueOn),
  };
  const day = Temporal.PlainDate.from(todayHere());
  const next = todoOf(todo, edit(stateOf(todo), changes, day, Temporal.Now.instant()));
  return next === todo ? todo : { ...next, ...named, ...(rule !== undefined && { repeat: rule }) };
}

/** Saved on the device by an app from before to-dos repeated, a to-do has none of these */
type SavedTodo = Omit<Todo, "repeat" | "lastDoneOn" | "lastMove"> &
  Partial<Pick<Todo, "repeat" | "lastDoneOn" | "lastMove">>;

/** The to-do as the rules take it */
function stateOf(todo: SavedTodo): TodoState {
  const { repeat = null, dueOn, doneAt, lastDoneOn = null, lastMove = null } = todo;
  return {
    repeat: repeat && ruleOf(repeat),
    dueOn: dayOf(dueOn),
    doneAt: doneAt === null ? null : Temporal.Instant.from(doneAt),
    lastDoneOn: dayOf(lastDoneOn),
    lastMove: lastMove && {
      skipped: lastMove.skipped,
      on: Temporal.PlainDate.from(lastMove.on),
      at: Temporal.Instant.from(lastMove.at),
      dueOn: Temporal.PlainDate.from(lastMove.dueOn),
      lastDoneOn: dayOf(lastMove.lastDoneOn),
    },
  };
}

/** `todo` as the rules left it, or the same to-do for null. Its rule stays as the API sent it. */
function todoOf(todo: Todo, next: TodoState | null): Todo {
  if (!next) return todo;
  const { dueOn, doneAt, lastDoneOn, lastMove } = next;
  return {
    ...todo,
    dueOn: text(dueOn),
    doneAt: text(doneAt),
    done: doneAt !== null,
    lastDoneOn: text(lastDoneOn),
    lastMove: lastMove && {
      ...lastMove,
      on: lastMove.on.toString(),
      at: lastMove.at.toString(),
      dueOn: lastMove.dueOn.toString(),
      lastDoneOn: text(lastMove.lastDoneOn),
    },
  };
}

/** A date or instant as the API sends it */
function text(value: Temporal.PlainDate | Temporal.Instant | null): string | null {
  return value?.toString() ?? null;
}

function dayOf(sent: string | null | undefined): Temporal.PlainDate | null {
  return sent ? Temporal.PlainDate.from(sent) : null;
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
