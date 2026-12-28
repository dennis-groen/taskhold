// What each thing a person does to their to-dos sends, and what the toast after it says. Each
// reads the to-dos on the device, does nothing when there's nothing to act on, and runs the change
// (todos.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { runChange, startChange } from "@/lib/offline-changes.ts";
import { repeatChange } from "@/lib/repeat-rules.ts";
import { createUndoHold } from "@/lib/undo-hold.ts";

import { todoActions, todoToast } from "./todo-actions.ts";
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
   * Sends only what's different from the to-do the form was `opened` with, so a tick on another device
   * meanwhile stays, and nothing when nothing is. A failure rolls back with a notice.
   */
  save: (opened: Todo, input: TodoInput) => void;
  /**
   * Ticks it off on `on` (today on this device). One that repeats moves to its next time, and
   * `onUndo` runs if that's taken back. False when it was ticked today already, which sends nothing.
   */
  tick: (todo: Todo, on: string, onUndo?: () => void) => boolean;
  /** Opens a done to-do again, or takes back a repeating one's tick */
  untick: (todo: Todo) => void;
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
  const setDone = (id: string, done: boolean) =>
    startChange(queryClient, todoChanges.update, { id, done });
  const takeBack = (id: string) => {
    const move = find(id)?.lastMove;
    if (move)
      startChange(queryClient, todoChanges.takeBack, { id, on: move.on, skipped: move.skipped });
  };

  return {
    add: (input) =>
      startChange(queryClient, todoChanges.add, { ...input, id: crypto.randomUUID() }),
    save: (opened, input) => {
      const changes = changedFields(opened, input);
      if (!find(opened.id) || Object.keys(changes).length === 0) return;
      startChange(queryClient, todoChanges.edit, { id: opened.id, ...changes });
    },
    tick: (todo, on, onUndo) => {
      if (!todo.repeat) {
        setDone(todo.id, true);
        return true;
      }
      const toast = todoToast(todo, "complete", on);
      if (!toast) return false;
      startChange(queryClient, todoChanges.complete, { id: todo.id, on }, { ...toast, onUndo });
      return true;
    },
    untick: (todo) => (todo.repeat ? takeBack(todo.id) : setDone(todo.id, false)),
    skip: (todo, on) => {
      const toast = todoToast(todo, "skip", on);
      if (toast) startChange(queryClient, todoChanges.skip, { id: todo.id, on }, toast);
    },
    putOff: (todo, on) => {
      const moved = todoActions(todo, on).putOff;
      const toast = todoToast(todo, "putOff", on);
      if (!moved || !toast || !todo.dueOn) return;
      const vars = { id: todo.id, dueOn: moved.dueOn, ifDueOn: todo.dueOn };
      startChange(queryClient, todoChanges.putOff, vars, toast);
    },
    takeBack,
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
  const rule = repeatChange(todo, input);
  // A set-days rule goes with the date it was picked with, one of its days, and a first rule with
  // the date it needs. Any other leaves the date a tick on another device may have moved.
  const needsDate = rule.repeat && (rule.repeat.kind === "fixed" || !todo.repeat);
  return {
    ...rule,
    ...(input.name !== todo.name && { name: input.name }),
    ...(input.notes !== todo.notes && { notes: input.notes }),
    ...((needsDate || input.dueOn !== todo.dueOn) && { dueOn: input.dueOn }),
  };
}
