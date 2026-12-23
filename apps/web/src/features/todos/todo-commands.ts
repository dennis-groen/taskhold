// What each thing a person does to their to-dos sends, and what the toast after it says. Each
// reads the to-dos on the device, does nothing when there's nothing to act on, and runs the change
// (todos.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { runChange, startChange } from "@/lib/offline-changes.ts";
import { createUndoHold } from "@/lib/undo-hold.ts";

import type { Todo, TodoInput } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

/**
 * To-dos moved to Chores here that are waiting out their Undo: a move shares the to-do and deletes
 * its notes, so it's sent only once it can't be taken back, and housemates never see a chore vanish
 */
export const movingTodos = createUndoHold();

export type TodoCommands = {
  add: (input: TodoInput) => void;
  /**
   * Sends only what's different from the to-do, and nothing when nothing is, so the sheet can close
   * at once. A failure rolls back with a notice.
   */
  save: (id: string, input: TodoInput) => void;
  setDone: (id: string, done: boolean) => void;
  /** Deletes it, with Undo */
  remove: (id: string) => void;
  /** Deletes the done ones, with Undo */
  clearDone: () => void;
  /**
   * Makes it a household chore: gone from the to-dos straight away, with Undo, and sent once that
   * closes and there is a connection. A failure brings it back with a notice.
   */
  moveToChores: (id: string) => void;
};

export function todoCommands(queryClient: QueryClient): TodoCommands {
  const todos = (): Todo[] =>
    movingTodos.onScreen(queryClient, queryClient.getQueryData(todosQuery().queryKey) ?? []);
  const find = (id: string) => todos().find((todo) => todo.id === id);

  return {
    add: (input) =>
      startChange(queryClient, todoChanges.add, { ...input, id: crypto.randomUUID() }),
    save: (id, input) => {
      const todo = find(id);
      if (!todo) return;
      const changes = changedFields(todo, input);
      if (Object.keys(changes).length === 0) return;
      startChange(queryClient, todoChanges.edit, { id, ...changes });
    },
    setDone: (id, done) => startChange(queryClient, todoChanges.update, { id, done }),
    remove: (id) => {
      const todo = find(id);
      if (!todo) return;
      startChange(queryClient, todoChanges.remove, id, { message: `${todo.name} deleted` });
    },
    clearDone: () => {
      const count = todos().filter((todo) => todo.done).length;
      if (count === 0) return;
      // The API clears every done to-do, so one on its way to Chores has to go there first
      movingTodos.commitNow(queryClient);
      startChange(queryClient, todoChanges.clearDone, null, {
        message: count === 1 ? "1 to-do cleared" : `${count} to-dos cleared`,
      });
    },
    moveToChores: (id) => {
      // Nothing for a second tap: it's off the screen already
      const todo = find(id);
      if (!todo) return;
      movingTodos.hold(
        queryClient,
        [id],
        {
          message: `${todo.name} moved to Chores`,
          detail: todo.notes
            ? "Everyone sees it once this closes, and its notes are deleted."
            : "Everyone sees it once this closes.",
        },
        () => runChange(queryClient, todoChanges.moveToChores, id),
      );
    },
  };
}

/** Only what's different from the to-do, so an edit from another device to the rest stays */
function changedFields(todo: Todo, input: TodoInput): Partial<TodoInput> {
  return {
    ...(input.name !== todo.name && { name: input.name }),
    ...(input.notes !== todo.notes && { notes: input.notes }),
    ...(input.dueOn !== todo.dueOn && { dueOn: input.dueOn }),
  };
}
