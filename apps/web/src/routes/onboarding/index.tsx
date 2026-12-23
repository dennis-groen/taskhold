import { createFileRoute } from "@tanstack/react-router";

import { AccountMenu } from "@/features/auth/components/AccountMenu.tsx";
import { HouseholdSetupPage } from "@/features/households/components/HouseholdSetupPage.tsx";

export const Route = createFileRoute("/onboarding/")({
  component: SetupRoute,
});

function SetupRoute() {
  const { user } = Route.useRouteContext();
  return <HouseholdSetupPage account={<AccountMenu user={user} />} />;
}
