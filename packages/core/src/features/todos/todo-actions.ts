import {
  actionsOn,
  edit,
  skipTime,
  takeBack,
  tick,
  type TodoState,
} from "@taskhold/api/todo-moves";

import { nextDue, today as todayHere } from "../../lib/dates.ts";
import { anchored, ruleOf, type RepeatInput } from "../../lib/repeat-rules.ts";

import type { Todo, TodoInput } from "./todos.api.ts";

export type TodoActions = {
  complete: { dueOn: string } | null;
  skip: { dueOn: string } | null;
  putOff: { dueOn: string } | null;
};

export type TodoAction = keyof TodoActions;

export function todoActions(todo: Todo, today: string): TodoActions {
  const { complete, skip, putOff } = actionsOn(stateOf(todo), Temporal.PlainDate.from(today));
  return { complete: offered(complete), skip: offered(skip), putOff: offered(putOff) };
}

const offered = (dueOn: Temporal.PlainDate | null) => dueOn && { dueOn: dueOn.toString() };

export function forgetsLastDone(todo: Todo, repeat: RepeatInput | null): boolean {
  return Boolean(todo.repeat && !repeat && (todo.lastDoneOn || todo.lastMove));
}

export function completed(todo: Todo, today: string): Todo {
  return todoOf(todo, tick(stateOf(todo), Temporal.PlainDate.from(today), Temporal.Now.instant()));
}

export function skippedOver(todo: Todo, today: string): Todo {
  const skipped = skipTime(stateOf(todo), Temporal.PlainDate.from(today), Temporal.Now.instant());
  return todoOf(todo, skipped.kind === "moved" ? skipped.todo : null);
}

export function takenBack(todo: Todo, move: { on: string; skipped: boolean }): Todo {
  return todoOf(todo, takeBack(stateOf(todo), { ...move, on: Temporal.PlainDate.from(move.on) }));
}

export type TodoEdit = Partial<TodoInput> & { done?: boolean; ifDueOn?: string };

export function edited(todo: Todo, { repeat, done, ifDueOn, ...fields }: TodoEdit): Todo {
  const { dueOn, ...named } = fields;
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

type SavedTodo = Omit<Todo, "repeat" | "lastDoneOn" | "lastMove"> &
  Partial<Pick<Todo, "repeat" | "lastDoneOn" | "lastMove">>;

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

function text(value: Temporal.PlainDate | Temporal.Instant | null): string | null {
  return value?.toString() ?? null;
}

function dayOf(sent: string | null | undefined): Temporal.PlainDate | null {
  return sent ? Temporal.PlainDate.from(sent) : null;
}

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
