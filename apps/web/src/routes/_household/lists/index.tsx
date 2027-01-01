import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ShoppingListsPage } from "@/features/shopping/components/ShoppingListsPage.tsx";
import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { otherHousemates } from "@taskhold/core/lib/shared-with.ts";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/lists/")({
  loader: ({ context }) => context.queryClient.query({ ...listsQuery(), staleTime: "static" }),
  component: ListsRoute,
});

function ListsRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  return <ShoppingListsPage otherMembers={otherHousemates(household.members, user.id)} />;
}
