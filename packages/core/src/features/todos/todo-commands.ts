import type { QueryClient } from "@tanstack/react-query";
import type { ChoreFromTodo } from "@taskhold/api/chore-from-todo";

import { runChange, startChange } from "../../lib/offline-changes.ts";
import { repeatChange } from "../../lib/repeat-rules.ts";
import { createUndoHold } from "../../lib/undo-hold.ts";
import { platform } from "../../lib/platform.ts";

import { todoActions, todoToast } from "./todo-actions.ts";
import { choreMove } from "./todo-sheet.ts";
import type { Todo, TodoInput } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

export const leavingTodos = createUndoHold();

export type TodoCommands = {
  add: (input: TodoInput) => void;
  save: (opened: Todo, input: TodoInput) => void;
  tick: (todo: Todo, on: string, onUndo?: () => void) => boolean;
  untick: (todo: Todo) => void;
  skip: (todo: Todo, on: string) => void;
  putOff: (todo: Todo, on: string) => void;
  takeBack: (id: string) => void;
  remove: (id: string) => void;
  clearDone: () => void;
  moveToChores: (id: string, options?: { shareNotes: boolean }) => void;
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
    add: (input) => startChange(queryClient, todoChanges.add, { ...input, id: platform().newId() }),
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
      leavingTodos.commitNow(queryClient);
      startChange(queryClient, todoChanges.clearDone, null, {
        message: count === 1 ? "1 to-do cleared" : `${count} to-dos cleared`,
      });
    },
    moveToChores: (id, { shareNotes } = { shareNotes: false }) => {
      const todo = find(id);
      if (!todo) return;
      const move = choreMove(todo, shareNotes);
      if (move === "notes-changed") return;
      const sharedNotes = move.notes;
      leavingTodos.hold(
        queryClient,
        [id],
        { message: "Moved to Chores", detail: movedDetail(move) },
        () =>
          sharedNotes !== null
            ? runChange(queryClient, todoChanges.moveWithNotes, { id, sharedNotes })
            : runChange(queryClient, todoChanges.moveToChores, id),
      );
    },
  };
}

function movedDetail({ notes, loses }: ChoreFromTodo): string {
  if (notes !== null) return "Everyone sees it once this closes, with its notes.";
  if (loses.notes) return "Everyone sees it once this closes. Its notes are deleted then.";
  return "Everyone sees it once this closes.";
}

function changedFields(todo: Todo, input: TodoInput): Partial<TodoInput> {
  const rule = repeatChange(todo, input);
  const needsDate = rule.repeat && (rule.repeat.kind === "fixed" || !todo.repeat);
  return {
    ...rule,
    ...(input.name !== todo.name && { name: input.name }),
    ...(input.notes !== todo.notes && { notes: input.notes }),
    ...((needsDate || input.dueOn !== todo.dueOn) && { dueOn: input.dueOn }),
  };
}
