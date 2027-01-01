import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { tripsQuery } from "@taskhold/core/features/away/away.queries.ts";
import { AwayPage } from "@/features/away/components/AwayPage.tsx";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/household/away")({
  loader: ({ context }) => context.queryClient.query({ ...tripsQuery(), staleTime: "static" }),
  component: AwayRoute,
});

function AwayRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  return (
    <SettingsPage title="Away">
      <AwayPage viewerId={user.id} members={household.members} />
    </SettingsPage>
  );
}
