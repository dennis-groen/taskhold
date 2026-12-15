import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { tripsQuery } from "@/features/away/away.queries.ts";
import { AwayBanner } from "@/features/away/components/AwayBanner.tsx";
import { useChoreList } from "@/features/chores/chores.hooks.ts";
import { choresQuery } from "@/features/chores/chores.queries.ts";
import { ChoresPage } from "@/features/chores/components/ChoresPage.tsx";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/chores/")({
  loader: ({ context }) => {
    // Time away shows over the list once it's here; the chores don't wait for it
    void context.queryClient.prefetchQuery(tripsQuery());
    return context.queryClient.ensureQueryData(choresQuery());
  },
  component: ChoresRoute,
});

function ChoresRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const waiting = useChoreList().filter((chore) => chore.held && !chore.done).length;
  return (
    <ChoresPage
      viewer={user}
      members={household.members}
      notice={<AwayBanner viewerId={user.id} members={household.members} waiting={waiting} />}
    />
  );
}
