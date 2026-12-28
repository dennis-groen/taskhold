// What each thing a person does to their to-dos sends, and what the toast after it says. Each
// reads the to-dos on the device, does nothing when there's nothing to act on, and runs the change
// (todos.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { runChange, startChange } from "@/lib/offline-changes.ts";
import { sameRepeat } from "@/lib/repeat-rules.ts";
import { createUndoHold } from "@/lib/undo-hold.ts";

import { completed, todoActions, todoToast } from "./todo-actions.ts";
import type { Todo, TodoInput } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

/**
 * To-dos deleted or moved to Chores here that are waiting out their Undo. Deleting one takes its
 * rhythm and when it was last done, and a move shares it and deletes its notes, so either is sent
 * only once it can't be taken back, and housemates never see a chore vanish.
 */
export const leavingTodos = createUndoHold();

export type TodoCommands = {
  add: (input: TodoInput) => void;
  /**
   * Sends only what's different from the to-do, and nothing when nothing is, so the sheet can close
   * at once. A failure rolls back with a notice.
   */
  save: (id: string, input: TodoInput) => void;
  setDone: (id: string, done: boolean) => void;
  /**
   * Ticks a repeating to-do off on `on` (today on this device), so it moves to its next time, and
   * returns it as it is now. `onUndo` runs if it's taken back.
   */
  complete: (todo: Todo, on: string, onUndo?: () => void) => Todo;
  /** Moves a repeating to-do to its next time without counting it as done */
  skip: (todo: Todo, on: string) => void;
  /** Moves the to-do to tomorrow when it's due */
  putOff: (todo: Todo, on: string) => void;
  /** Takes back a repeating to-do's latest tick or skip */
  takeBack: (id: string) => void;
  /** Takes it off the screen and offers Undo; it's deleted once that closes */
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
    leavingTodos.onScreen(queryClient, queryClient.getQueryData(todosQuery().queryKey) ?? []);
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
    complete: (todo, on, onUndo) => {
      const toast = todoToast(todo, "complete", on);
      if (!toast) return todo;
      startChange(queryClient, todoChanges.complete, { id: todo.id, on }, { ...toast, onUndo });
      return completed(todo, on);
    },
    skip: (todo, on) => {
      const toast = todoToast(todo, "skip", on);
      if (toast) startChange(queryClient, todoChanges.skip, { id: todo.id, on }, toast);
    },
    putOff: (todo, on) => {
      const moved = todoActions(todo, on).putOff;
      const toast = todoToast(todo, "putOff", on);
      if (!moved || !toast) return;
      startChange(queryClient, todoChanges.putOff, { id: todo.id, dueOn: moved.dueOn }, toast);
    },
    takeBack: (id) => {
      if (find(id)?.lastMove) startChange(queryClient, todoChanges.takeBack, id);
    },
    remove: (id) => {
      const todo = find(id);
      if (!todo) return;
      leavingTodos.hold(queryClient, [id], { message: `${todo.name} deleted` }, () =>
        runChange(queryClient, todoChanges.remove, id),
      );
    },
    clearDone: () => {
      const count = todos().filter((todo) => todo.done).length;
      if (count === 0) return;
      // The API clears every done to-do, so one on its way to Chores has to go there first
      leavingTodos.commitNow(queryClient);
      startChange(queryClient, todoChanges.clearDone, null, {
        message: count === 1 ? "1 to-do cleared" : `${count} to-dos cleared`,
      });
    },
    moveToChores: (id) => {
      // Nothing for a second tap: it's off the screen already
      const todo = find(id);
      if (!todo) return;
      leavingTodos.hold(
        queryClient,
        [id],
        {
          message: "Moved to Chores",
          detail: todo.notes
            ? "Everyone sees it once this closes. Its notes are deleted then."
            : "Everyone sees it once this closes.",
        },
        () => runChange(queryClient, todoChanges.moveToChores, id),
      );
    },
  };
}

/** Only what's different from the to-do, so an edit from another device to the rest stays */
function changedFields(todo: Todo, input: TodoInput): Partial<TodoInput> {
  // A fixed rule moved to another of its days starts its rhythm there, so it's sent again to be
  // anchored anew. Putting a to-do off moves only its date, and keeps the anchor.
  const movedFixed = input.repeat?.kind === "fixed" && input.dueOn !== todo.dueOn;
  return {
    ...((movedFixed || !sameRepeat(input.repeat, todo.repeat)) && { repeat: input.repeat }),
    ...(input.name !== todo.name && { name: input.name }),
    ...(input.notes !== todo.notes && { notes: input.notes }),
    ...(input.dueOn !== todo.dueOn && { dueOn: input.dueOn }),
  };
}
