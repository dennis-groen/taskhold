import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { useWaitingVars } from "../../lib/offline-changes.ts";
import { useOnScreen } from "../../lib/undo-hold.ts";

import { leavingTodos, todoCommands, type TodoCommands } from "./todo-commands.ts";
import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

export function useTodos() {
  const { data: all } = useSuspenseQuery(todosQuery());
  const todos = useOnScreen(leavingTodos, all);
  return { todos, ...useManageTodos() };
}

export function useManageTodos(): TodoCommands {
  return todoCommands(useQueryClient());
}

export function useTodoList(): Todo[] {
  const { data: all = [] } = useQuery(todosQuery());
  return useOnScreen(leavingTodos, all);
}

export function usePendingTickIds(): Set<string> {
  const ticks = useWaitingVars(todoChanges.update).filter((vars) => vars.done !== undefined);
  const completions = useWaitingVars(todoChanges.complete);
  return new Set([...ticks, ...completions].map((vars) => vars.id));
}
