import { QueryClient } from "@tanstack/react-query";
import { awayChanges } from "@taskhold/core/features/away/away.changes.ts";
import { choreChanges } from "@taskhold/core/features/chores/chores.changes.ts";
import { houseInfoChanges } from "@taskhold/core/features/house-info/house-info.changes.ts";
import { mealChanges } from "@taskhold/core/features/meals/meals.changes.ts";
import { shoppingChanges } from "@taskhold/core/features/shopping/shopping.changes.ts";
import { todoChanges } from "@taskhold/core/features/todos/todos.changes.ts";
import { registerAllChanges } from "@taskhold/core/lib/offline-changes.ts";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      gcTime: Temporal.Duration.from({ hours: 24 }).total("milliseconds"),
    },
  },
});

registerAllChanges(queryClient, {
  shopping: shoppingChanges,
  chores: choreChanges,
  todos: todoChanges,
  "house-info": houseInfoChanges,
  meals: mealChanges,
  away: awayChanges,
});
