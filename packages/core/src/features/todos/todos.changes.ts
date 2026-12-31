import { defineChange } from "../../lib/offline-changes.ts";
import { anchored } from "../../lib/repeat-rules.ts";

import { completed, edited, skippedOver, takenBack, type TodoEdit } from "./todo-actions.ts";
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
} from "./todos.api.ts";
import { todosQuery } from "./todos.queries.ts";

export type TodoChanges = TodoEdit & { id: string };

export type MoveTodo = { id: string; on: string };

export type PutOffTodo = { id: string; dueOn: string; ifDueOn: string };

export type TakeBackTodo = MoveTodo & { skipped: boolean };

const theTodos = () => todosQuery().queryKey;

const repeatable = { idempotent: true, ordered: true, target: theTodos };

const nameOf = (todos: Todo[] | undefined, id: string) =>
  todos?.find((todo) => todo.id === id)?.name ?? "a to-do";

const replaced = (list: Todo[], id: string, by: (todo: Todo) => Todo) =>
  list.map((todo) => (todo.id === id ? by(todo) : todo));

const update = {
  ...repeatable,
  send: ({ id, ...changes }: TodoChanges) => updateTodo(id, changes),
  describe: ({ id, done }: TodoChanges, todos: Todo[] | undefined) => {
    const name = nameOf(todos, id);
    return done === undefined ? `Changed ${name}` : `${done ? "Ticked" : "Unticked"} ${name}`;
  },
  apply: (list: Todo[], { id, ...changes }: TodoChanges) =>
    replaced(list, id, (todo) => edited(todo, changes)),
};

const changeTodo = defineChange("todos", "update", update);

const MOVE_FAILED = "Couldn't move that. Check your connection and try again.";

const takeBack = defineChange("todos", "take-back", {
  idempotent: false,
  ordered: true,
  send: ({ id, ...move }: TakeBackTodo) => undoTodoMove(id, move),
  target: theTodos,
  describe: ({ id }, todos) => `Took back ${nameOf(todos, id)}`,
  apply: (list, { id, on, skipped }) =>
    replaced(list, id, (todo) => takenBack(todo, { on, skipped })),
  failure: "Couldn't undo that. Try again.",
});

const restore = defineChange("todos", "restore", {
  ...repeatable,
  send: async (removed: Todo[]) => {
    for (const { id, name, notes, dueOn, done } of removed) {
      await createTodo({ id, name, notes, dueOn });
      if (done) await updateTodo(id, { done });
    }
  },
  apply: (list, removed) => [...list, ...removed],
});

const movingToChores = {
  idempotent: false,
  ordered: true,
  target: theTodos,
  alsoChanges: ["chores" as const],
  failure: "Couldn't move it to chores. Try again.",
};

export const todoChanges = {
  add: defineChange("todos", "add", {
    ...repeatable,
    send: (input: NewTodo) => createTodo(input),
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

  complete: defineChange("todos", "complete", {
    ...repeatable,
    send: ({ id, on }: MoveTodo) => completeTodo(id, on),
    describe: ({ id }, todos) => `Ticked ${nameOf(todos, id)}`,
    apply: (list, { id, on }) => replaced(list, id, (todo) => completed(todo, on)),
    failure: "Couldn't tick that off. Check your connection and try again.",
    undo: { by: takeBack, vars: ({ id, on }) => ({ id, on, skipped: false }) },
  }),

  skip: defineChange("todos", "skip", {
    ...repeatable,
    send: ({ id, on }: MoveTodo) => skipTodo(id, on),
    describe: ({ id }, todos) => `Skipped ${nameOf(todos, id)}`,
    apply: (list, { id, on }) => replaced(list, id, (todo) => skippedOver(todo, on)),
    failure: MOVE_FAILED,
    undo: { by: takeBack, vars: ({ id, on }) => ({ id, on, skipped: true }) },
  }),

  takeBack,

  putOff: defineChange("todos", "put-off", {
    ...repeatable,
    send: ({ id, dueOn, ifDueOn }: PutOffTodo) => updateTodo(id, { dueOn, ifDueOn }),
    describe: ({ id }, todos) => `Put off ${nameOf(todos, id)}`,
    apply: (list, { id, ...changes }) => replaced(list, id, (todo) => edited(todo, changes)),
    failure: MOVE_FAILED,
    undo: {
      by: changeTodo,
      vars: ({ id, dueOn, ifDueOn }) => ({ id, dueOn: ifDueOn, ifDueOn: dueOn }),
    },
  }),

  edit: defineChange("todos", "edit", {
    ...update,
    failure: "Couldn't save the to-do. Check your connection and try again.",
  }),

  remove: defineChange("todos", "remove", {
    idempotent: true,
    ordered: true,
    send: (id: string) => deleteTodo(id),
    target: theTodos,
    describe: () => "Deleted a to-do",
    apply: (list, id) => list.filter((todo) => todo.id !== id),
  }),

  moveToChores: defineChange("todos", "move-to-chores", {
    ...movingToChores,
    send: (id: string) => moveToChores(id),
    describe: (id, todos) => `Moved ${nameOf(todos, id)} to Chores`,
    apply: (list, id) => list.filter((todo) => todo.id !== id),
  }),

  moveWithNotes: defineChange("todos", "move-with-notes", {
    ...movingToChores,
    send: ({ id, sharedNotes }: { id: string; sharedNotes: string }) =>
      moveToChores(id, { sharedNotes }),
    describe: ({ id }, todos) => `Moved ${nameOf(todos, id)} to Chores`,
    apply: (list, { id }) => list.filter((todo) => todo.id !== id),
  }),

  clearDone: defineChange("todos", "clear-done", {
    ...repeatable,
    send: (_vars: null) => clearDoneTodos(),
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
