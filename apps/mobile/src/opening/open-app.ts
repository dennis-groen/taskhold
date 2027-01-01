import type { QueryClient } from "@tanstack/react-query";
import type { Viewer } from "@taskhold/core/features/auth/auth.api.ts";
import { whoIsSignedIn } from "@taskhold/core/features/auth/viewer-check.ts";
import {
  openHousehold,
  type OpenHousehold,
} from "@taskhold/core/features/households/household-check.ts";
import { fetchListsAhead } from "@taskhold/core/features/shopping/lists-ahead.ts";
import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";

export type Home = {
  kind: "home";
  user: NonNullable<Viewer["user"]>;
  household: OpenHousehold;
  demoEndsAt: string | null;
};

export type Opened =
  | { kind: "unreachable" }
  | { kind: "signed-out"; demo: boolean }
  | { kind: "no-household" }
  | Home;

export async function openApp(
  queryClient: QueryClient,
  { wait }: { wait: boolean },
): Promise<Opened> {
  try {
    const { viewer, offline, unconfirmed } = await whoIsSignedIn(queryClient, { wait });
    if (!viewer.user) return { kind: "signed-out", demo: viewer.demo.available };
    if (!viewer.household) return { kind: "no-household" };
    const household = await openHousehold(
      queryClient,
      { householdId: viewer.household.id, offline, unconfirmed },
      () => queryClient.query({ ...listsQuery(), staleTime: "static" }),
    );
    if (!household) return { kind: "unreachable" };
    if (household.whole) fetchListsAhead(queryClient);
    return { kind: "home", user: viewer.user, household, demoEndsAt: viewer.demo.endsAt };
  } catch {
    return { kind: "unreachable" };
  }
}
