// Every change to the viewer's to-dos (see lib/offline-changes.ts). Everything a change needs
// travels in its variables, which are saved with it on the device; their shape is part of what a
// phone may still have waiting, so change it only with care.
import { defineChange } from "@/lib/offline-changes.ts";

import {
  clearDoneTodos,
  createTodo,
  deleteTodo,
  moveToChores,
  updateTodo,
  type Todo,
  type TodoInput,
} from "./todos.api.ts";
import { todosQuery } from "./todos.queries.ts";
import { m } from "@/paraglide/messages.js";

export type TodoChanges = Partial<TodoInput> & { id: string; done?: boolean };

const theTodos = () => todosQuery().queryKey;

// Ordered, so done and not-done arrive as they were tapped, and never before the to-do's add
const update = {
  idempotent: true,
  ordered: true,
  send: ({ id, ...changes }: TodoChanges) => updateTodo(id, changes),
  target: theTodos,
  describe: ({ id, done }: TodoChanges, todos: Todo[] | undefined) => {
    const name = todos?.find((todo) => todo.id === id)?.name ?? m.todos_a_todo();
    if (done === undefined) return m.todos_change_changed({ name });
    return done ? m.todos_change_ticked({ name }) : m.todos_change_unticked({ name });
  },
  apply: (list: Todo[], { id, ...changes }: TodoChanges) =>
    list.map((todo) =>
      todo.id === id
        ? {
            ...todo,
            ...changes,
            ...(changes.done !== undefined && {
              doneAt: changes.done ? Temporal.Now.instant().toString() : null,
            }),
          }
        : todo,
    ),
};

// Brings deleted to-dos back as they were, with the same ids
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
    send: (input: TodoInput & { id: string }) => createTodo(input),
    target: theTodos,
    describe: ({ name }) => m.todos_change_added({ name }),
    apply: (list, input) => [
      ...list,
      { ...input, done: false, doneAt: null, createdAt: Temporal.Now.instant().toString() },
    ],
  }),

  update: defineChange("todos", "update", update),
  // Edits from the to-do's sheet, which closes straight away. Its own change, with its own
  // notice; the key is kept, as phones may still have edits waiting under it.
  edit: defineChange("todos", "edit", {
    ...update,
    failure: m.todos_save_failed(),
  }),

  // A second delete fails, as the to-do is gone
  remove: defineChange("todos", "remove", {
    idempotent: false,
    ordered: true,
    send: (id: string) => deleteTodo(id),
    target: theTodos,
    describe: () => m.todos_change_deleted(),
    apply: (list, id) => list.filter((todo) => todo.id !== id),
    undo: {
      by: restore,
      vars: (id, before) => {
        const todo = before?.find((candidate) => candidate.id === id);
        return todo ? [todo] : null;
      },
    },
  }),

  // Makes it a one-off household chore. A second move fails, as the to-do is gone. The chore shows
  // once the API has it: only the API knows the chore it makes.
  moveToChores: defineChange("todos", "move-to-chores", {
    idempotent: false,
    ordered: true,
    send: (id: string) => moveToChores(id),
    target: theTodos,
    describe: (id, todos) =>
      m.todos_change_moved({
        name: todos?.find((todo) => todo.id === id)?.name ?? m.todos_a_todo(),
      }),
    apply: (list, id) => list.filter((todo) => todo.id !== id),
    failure: m.todos_move_failed(),
  }),

  clearDone: defineChange("todos", "clear-done", {
    idempotent: true,
    ordered: true,
    send: (_vars: null) => clearDoneTodos(),
    target: theTodos,
    describe: () => m.todos_change_cleared(),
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
