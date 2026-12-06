// What each thing a person does to their to-dos sends, and what the toast after it says. Each
// reads the to-dos on the device, does nothing when there's nothing to act on, and runs the change
// (todos.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { notifyAction } from "@/lib/feedback.ts";
import { refetchArea, runChange, startChange } from "@/lib/offline-changes.ts";

import type { Todo, TodoInput } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";
import { m } from "@/paraglide/messages.js";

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
   * Makes it a household chore: gone from the to-dos straight away, and sent once there is a
   * connection. `onView` is the toast's View button. A failure brings it back with a notice.
   */
  moveToChores: (id: string, onView: () => void) => void;
};

export function todoCommands(queryClient: QueryClient): TodoCommands {
  const todos = (): Todo[] => queryClient.getQueryData(todosQuery().queryKey) ?? [];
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
      startChange(queryClient, todoChanges.remove, id, {
        message: m.todos_deleted({ name: todo.name }),
      });
    },
    clearDone: () => {
      const count = todos().filter((todo) => todo.done).length;
      if (count === 0) return;
      startChange(queryClient, todoChanges.clearDone, null, {
        message: m.todos_cleared({ count }),
      });
    },
    moveToChores: (id, onView) => {
      const todo = find(id);
      if (!todo) return;
      runChange(queryClient, todoChanges.moveToChores, id)
        // The household's chores now have it; the live update may not come (no live connection)
        .then(() => refetchArea(queryClient, "chores"))
        // A failure brings it back and says so by itself
        .catch(() => {});
      notifyAction(
        m.todos_moved_to_chores(),
        { label: m.todos_view(), onClick: onView },
        todo.notes
          ? m.todos_shared_now_notes({ name: todo.name })
          : m.todos_shared_now({ name: todo.name }),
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
