import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";

import { ListNotFound } from "@/features/shopping/components/ListNotFound.tsx";
import { ShoppingListPage } from "@/features/shopping/components/ShoppingListPage.tsx";
import { isListGone, listQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { otherHousemates } from "@taskhold/core/lib/shared-with.ts";

const householdRoute = getRouteApi("/_household");

const LIST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/_household/lists/$listId")({
  loader: async ({ context, params }) => {
    if (!LIST_ID.test(params.listId)) throw notFound();
    try {
      await context.queryClient.query({ ...listQuery(params.listId), staleTime: "static" });
    } catch (err) {
      if (isListGone(err)) throw notFound();
      throw err;
    }
  },
  notFoundComponent: ListNotFound,
  component: ListRoute,
});

function ListRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  return (
    <ShoppingListPage hasHousemates={otherHousemates(household.members, user.id).length > 0} />
  );
}
