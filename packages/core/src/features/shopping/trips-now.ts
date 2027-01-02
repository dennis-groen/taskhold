import { oldestRunningStart } from "@taskhold/api/trip-length";
import type { QueryClient } from "@tanstack/react-query";

import type { PersonSummary } from "../../lib/shared-with.ts";

import type { ShoppingList } from "./shopping.api.ts";
import { shoppingKeys } from "./shopping.queries.ts";
import { shoppersOn, shoppingWith, tripOf } from "./shopping-trip.ts";

export type TripNow = {
  listId: string;
  listName: string;
  who: string;
  yours: boolean;
  shoppers: PersonSummary[];
};

export function tripsNow(lists: readonly ShoppingList[], viewerId: string): TripNow[] {
  return lists.flatMap((list) => {
    const who = shoppingWith(list, viewerId);
    if (!who) return [];
    return [
      {
        listId: list.id,
        listName: list.name,
        who,
        yours: tripOf(list, viewerId).me !== null,
        shoppers: [...shoppersOn(list.trip)],
      },
    ];
  });
}

export function listYoureShopping(queryClient: QueryClient, viewerId: string): string | null {
  const saved = queryClient.getQueriesData<ShoppingList>({ queryKey: shoppingKeys.openLists() });
  const oldest = oldestRunningStart(Temporal.Now.instant());
  const mine = saved.find(([, list]) => {
    if (!list) return false;
    const { trip, me } = tripOf(list, viewerId);
    return me !== null && Temporal.Instant.compare(trip?.startedAt ?? oldest, oldest) >= 0;
  });
  return mine?.[1]?.id ?? null;
}
