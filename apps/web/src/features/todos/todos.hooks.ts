import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { useWaitingVars } from "@/lib/offline-changes.ts";
import { useOnScreen } from "@/lib/undo-hold.ts";

import { movingTodos, todoCommands } from "./todo-commands.ts";
import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

/**
 * The viewer's private to-dos, plus every change to them (todo-commands.ts decides what each sends
 * and says). Changes show on screen straight away and are rolled back if the API rejects them.
 */
export function useTodos() {
  const { data: all } = useSuspenseQuery(todosQuery());
  const todos = useOnScreen(movingTodos, all);
  return { todos, ...todoCommands(useQueryClient()) };
}

/** The viewer's to-dos once they've loaded, for pages that don't wait for them (empty until then) */
export function useTodoList(): Todo[] {
  const { data: all = [] } = useQuery(todosQuery());
  return useOnScreen(movingTodos, all);
}

/** To-do ids ticked or unticked on this device whose tick is still waiting to reach the server */
export function usePendingTickIds(): Set<string> {
  return new Set(
    useWaitingVars(todoChanges.update)
      .filter((vars) => vars.done !== undefined)
      .map((vars) => vars.id),
  );
}
