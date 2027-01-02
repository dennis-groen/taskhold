import { QueryClient, onlineManager } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import { PageSkeleton } from "./components/PageSkeleton.tsx";
import { choreChanges } from "@taskhold/core/features/chores/chores.changes.ts";
import { houseInfoChanges } from "@taskhold/core/features/house-info/house-info.changes.ts";
import { mealChanges } from "@taskhold/core/features/meals/meals.changes.ts";
import { shoppingChanges } from "@taskhold/core/features/shopping/shopping.changes.ts";
import { todoChanges } from "@taskhold/core/features/todos/todos.changes.ts";
import { awayChanges } from "@taskhold/core/features/away/away.changes.ts";
import { registerAllChanges } from "@taskhold/core/lib/offline-changes.ts";
import { PAGE_PENDING } from "./lib/page-pending.ts";
import { routeTree } from "./routeTree.gen";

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

onlineManager.setOnline(navigator.onLine);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreloadStaleTime: 0,
  defaultPendingComponent: PageSkeleton,
  ...PAGE_PENDING,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface HistoryState {
    startsAdding?: boolean;
  }
}
