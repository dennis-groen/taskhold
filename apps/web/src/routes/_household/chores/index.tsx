import { noop } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { tripsQuery } from "@taskhold/core/features/away/away.queries.ts";
import { AwayBanner } from "@/features/away/components/AwayBanner.tsx";
import { useChoreList } from "@taskhold/core/features/chores/chores.hooks.ts";
import { choresQuery } from "@taskhold/core/features/chores/chores.queries.ts";
import { ChoresPage } from "@/features/chores/components/ChoresPage.tsx";
import { useTodoList } from "@taskhold/core/features/todos/todos.hooks.ts";

const ReminderCard = lazy(() =>
  import("@/features/reminders/components/ReminderCard.tsx").then(
    (loaded) => ({ default: loaded.ReminderCard }),
    () => ({ default: () => null }),
  ),
);

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/chores/")({
  loader: ({ context }) => {
    void context.queryClient.query(tripsQuery()).catch(noop);
    return context.queryClient.query({ ...choresQuery(), staleTime: "static" });
  },
  component: ChoresRoute,
});

function ChoresRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const chores = useChoreList();
  const todos = useTodoList();
  const waiting = chores.filter((chore) => chore.held && !chore.done).length;
  return (
    <ChoresPage
      viewer={user}
      members={household.members}
      notice={
        <>
          <AwayBanner viewerId={user.id} members={household.members} waiting={waiting} />
          <Suspense fallback={null}>
            <ReminderCard chores={chores} todos={todos} viewerId={user.id} />
          </Suspense>
        </>
      }
    />
  );
}
