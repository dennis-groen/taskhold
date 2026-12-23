import { createFileRoute } from "@tanstack/react-router";

import { AccountMenu } from "@/features/auth/components/AccountMenu.tsx";
import { CreateHouseholdPage } from "@/features/households/components/CreateHouseholdPage.tsx";

export const Route = createFileRoute("/onboarding/create")({
  component: SetupRoute,
});

function SetupRoute() {
  const { user } = Route.useRouteContext();
  return <CreateHouseholdPage account={<AccountMenu user={user} />} />;
}
