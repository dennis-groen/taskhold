import { queryOptions } from "@tanstack/react-query";

import { fetchTodos } from "./todos.api.ts";

export const todoKeys = {
  all: ["todos"] as const,
  list: () => [...todoKeys.all, "list"] as const,
};

export const todosQuery = () =>
  queryOptions({
    queryKey: todoKeys.list(),
    queryFn: fetchTodos,
  });
