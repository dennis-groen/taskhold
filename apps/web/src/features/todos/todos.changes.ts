// Every change to the viewer's to-dos (see lib/offline-changes.ts). Everything a change needs
// travels in its variables, which are saved with it on the device; their shape is part of what a
// phone may still have waiting, so change it only with care.
import { today } from "@/lib/dates.ts";
import { defineChange } from "@/lib/offline-changes.ts";
import { anchored } from "@/lib/repeat-rules.ts";

import { completed, skippedOver, takenBack } from "./todo-actions.ts";
import {
  clearDoneTodos,
  completeTodo,
  createTodo,
  deleteTodo,
  moveToChores,
  skipTodo,
  undoTodoMove,
  updateTodo,
  type NewTodo,
  type Todo,
  type TodoInput,
} from "./todos.api.ts";
import { todosQuery } from "./todos.queries.ts";

/** `ifDueOn`: only while that's its due date, for a date moved from there */
export type TodoChanges = Partial<TodoInput> & {
  id: string;
  done?: boolean;
  ifDueOn?: string;
};

/** A tick or skip of a repeating to-do, `on` the day it was made on this device */
export type MoveTodo = { id: string; on: string };

/** Moving its due date from `ifDueOn` to `dueOn` */
export type PutOffTodo = { id: string; dueOn: string; ifDueOn: string };

/** Taking back the tick or skip made `on` that day */
export type TakeBackTodo = MoveTodo & { skipped: boolean };

const theTodos = () => todosQuery().queryKey;

// Ordered, so done and not-done arrive as they were tapped, and never before the to-do's add
const update = {
  idempotent: true,
  ordered: true,
  send: ({ id, ...changes }: TodoChanges) => updateTodo(id, changes),
  target: theTodos,
  describe: ({ id, done }: TodoChanges, todos: Todo[] | undefined) => {
    const name = todos?.find((todo) => todo.id === id)?.name ?? "a to-do";
    return done === undefined ? `Changed ${name}` : `${done ? "Ticked" : "Unticked"} ${name}`;
  },
  apply: (list: Todo[], { id, ...changes }: TodoChanges) =>
    list.map((todo) => (todo.id === id ? edited(todo, changes) : todo)),
};

/** The to-do after an edit, by the API's own rules: one that stops repeating forgets its past */
function edited(todo: Todo, { repeat, done, ifDueOn, ...fields }: Omit<TodoChanges, "id">): Todo {
  if (ifDueOn && overtaken(todo, ifDueOn, fields.dueOn)) return todo;
  const next: Todo = {
    ...todo,
    ...fields,
    // A fixed rule is anchored on the due date it's set with, as the API does
    ...(repeat !== undefined && { repeat: anchored(repeat, fields.dueOn ?? todo.dueOn) }),
    // A tick's Undo would bring back a date from before this one
    ...((repeat !== undefined || fields.dueOn !== undefined) && { lastMove: null }),
  };
  if (next.repeat) {
    // Never done itself: ticked here before it was made to repeat on another device, it moves on
    if (done !== undefined) return done ? completed(next, today()) : takenBack(next);
    return { ...next, done: false, doneAt: null };
  }
  return {
    ...next,
    ...(todo.repeat && { lastDoneOn: null, lastMove: null }),
    ...(done !== undefined && { done, doneAt: done ? Temporal.Now.instant().toString() : null }),
  };
}

/**
 * Whether a put-off from `ifDueOn`, or its Undo, comes after a tick or skip on another device, as
 * the API decides it
 */
function overtaken(todo: Todo, ifDueOn: string, to: string | null | undefined): boolean {
  if (todo.dueOn !== ifDueOn) return true;
  return Boolean(to && to < ifDueOn && todo.lastMove);
}

const changeTodo = defineChange("todos", "update", update);

/** What a waiting change calls the to-do it's about */
const nameOf = (todos: Todo[] | undefined, id: string) =>
  todos?.find((todo) => todo.id === id)?.name ?? "a to-do";

const replaced = (list: Todo[], id: string, by: (todo: Todo) => Todo) =>
  list.map((todo) => (todo.id === id ? by(todo) : todo));

const MOVE_FAILED = "Couldn't move that. Check your connection and try again.";

// Shown straight away, as the to-do remembers what its latest tick or skip changed. A second one
// has nothing left to take back.
const takeBack = defineChange("todos", "take-back", {
  idempotent: false,
  ordered: true,
  send: ({ id, ...move }: TakeBackTodo) => undoTodoMove(id, move),
  target: theTodos,
  describe: ({ id }, todos) => `Took back ${nameOf(todos, id)}`,
  apply: (list, { id, on, skipped }) =>
    replaced(list, id, (todo) =>
      todo.lastMove?.on === on && todo.lastMove.skipped === skipped ? takenBack(todo) : todo,
    ),
  failure: "Couldn't undo that. Try again.",
});

// Brings deleted to-dos back as they were, with the same ids. Only one-off ones: Clear done never
// has another, and deleting waits out its Undo instead (todo-commands.ts).
const restore = defineChange("todos", "restore", {
  idempotent: true,
  ordered: true,
  send: async (removed: Todo[]) => {
    for (const { id, name, notes, dueOn, done } of removed) {
      await createTodo({ id, name, notes, dueOn });
      if (done) await updateTodo(id, { done });
    }
  },
  target: theTodos,
  apply: (list, removed) => [...list, ...removed],
});

export const todoChanges = {
  // The id comes from the app, so the API ignores a second copy
  add: defineChange("todos", "add", {
    idempotent: true,
    ordered: true,
    send: (input: NewTodo) => createTodo(input),
    target: theTodos,
    describe: ({ name }) => `Added ${name}`,
    apply: (list, { repeat = null, ...input }) => [
      ...list,
      {
        ...input,
        repeat: anchored(repeat, input.dueOn),
        done: false,
        doneAt: null,
        lastDoneOn: null,
        lastMove: null,
        createdAt: Temporal.Now.instant().toString(),
      },
    ],
  }),

  update: changeTodo,

  // Ticks off a repeating to-do. The API ignores a second tick on the same day.
  complete: defineChange("todos", "complete", {
    idempotent: true,
    ordered: true,
    send: ({ id, on }: MoveTodo) => completeTodo(id, on),
    target: theTodos,
    describe: ({ id }, todos) => `Ticked ${nameOf(todos, id)}`,
    apply: (list, { id, on }) => replaced(list, id, (todo) => completed(todo, on)),
    failure: "Couldn't tick that off. Check your connection and try again.",
    undo: { by: takeBack, vars: ({ id, on }) => ({ id, on, skipped: false }) },
  }),

  // The API ignores a second skip on the same day
  skip: defineChange("todos", "skip", {
    idempotent: true,
    ordered: true,
    send: ({ id, on }: MoveTodo) => skipTodo(id, on),
    target: theTodos,
    describe: ({ id }, todos) => `Skipped ${nameOf(todos, id)}`,
    apply: (list, { id, on }) => replaced(list, id, (todo) => skippedOver(todo, on)),
    failure: MOVE_FAILED,
    undo: { by: takeBack, vars: ({ id, on }) => ({ id, on, skipped: true }) },
  }),

  takeBack,

  // Moves the date and nothing else, so a fixed rule keeps its rhythm. One that waited offline while
  // another device ticked it does nothing.
  putOff: defineChange("todos", "put-off", {
    idempotent: true,
    ordered: true,
    send: ({ id, dueOn, ifDueOn }: PutOffTodo) => updateTodo(id, { dueOn, ifDueOn }),
    target: theTodos,
    describe: ({ id }, todos) => `Put off ${nameOf(todos, id)}`,
    apply: (list, { id, ...changes }) => replaced(list, id, (todo) => edited(todo, changes)),
    failure: MOVE_FAILED,
    undo: {
      by: changeTodo,
      vars: ({ id, dueOn, ifDueOn }) => ({ id, dueOn: ifDueOn, ifDueOn: dueOn }),
    },
  }),

  // Edits from the to-do's sheet, which closes straight away. Its own change, with its own
  // notice; the key is kept, as phones may still have edits waiting under it.
  edit: defineChange("todos", "edit", {
    ...update,
    failure: "Couldn't save the to-do. Check your connection and try again.",
  }),

  // A second delete fails, as the to-do is gone
  remove: defineChange("todos", "remove", {
    idempotent: false,
    ordered: true,
    send: (id: string) => deleteTodo(id),
    target: theTodos,
    describe: () => "Deleted a to-do",
    apply: (list, id) => list.filter((todo) => todo.id !== id),
  }),

  // Makes it a household chore. A second move fails, as the to-do is gone. The chore shows
  // once the API has it: only the API knows the chore it makes, so the chores are refetched.
  moveToChores: defineChange("todos", "move-to-chores", {
    idempotent: false,
    ordered: true,
    send: (id: string) => moveToChores(id),
    target: theTodos,
    alsoChanges: ["chores"],
    describe: (id, todos) =>
      `Moved ${todos?.find((todo) => todo.id === id)?.name ?? "a to-do"} to Chores`,
    apply: (list, id) => list.filter((todo) => todo.id !== id),
    failure: "Couldn't move it to chores. Try again.",
  }),

  clearDone: defineChange("todos", "clear-done", {
    idempotent: true,
    ordered: true,
    send: (_vars: null) => clearDoneTodos(),
    target: theTodos,
    describe: () => "Cleared done to-dos",
    apply: (list) => list.filter((todo) => !todo.done),
    undo: {
      by: restore,
      vars: (_vars, before) => {
        const done = before?.filter((todo) => todo.done) ?? [];
        return done.length > 0 ? done : null;
      },
    },
  }),

  restore,
};
