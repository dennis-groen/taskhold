import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { todoCommands } from "./todo-commands.ts";
import { todosQuery } from "./todos.queries.ts";

/**
 * The viewer's private to-dos, plus every change to them (todo-commands.ts decides what each sends
 * and says). Changes show on screen straight away and are rolled back if the API rejects them.
 */
export function useTodos() {
  const { data: todos } = useSuspenseQuery(todosQuery());
  return { todos, ...todoCommands(useQueryClient()) };
}
