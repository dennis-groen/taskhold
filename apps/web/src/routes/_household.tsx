import { noop, useQuery, type QueryClient, type QueryKey } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  redirect,
  useMatchRoute,
  useMatches,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { useLayoutEffect, type ReactNode } from "react";

import { JotButton } from "@/components/JotButton.tsx";
import { HouseholdShell, type RailInfo } from "@/components/layout/HouseholdShell.tsx";
import { PageSkeleton } from "@/components/PageSkeleton.tsx";
import { WhatsNewToast } from "@/components/WhatsNewToast.tsx";
import { tripsQuery } from "@taskhold/core/features/away/away.queries.ts";
import { choresQuery } from "@taskhold/core/features/chores/chores.queries.ts";
import { useChoreList } from "@taskhold/core/features/chores/chores.hooks.ts";
import { ViewerUnavailableError } from "@taskhold/core/features/auth/auth.api.ts";
import { DemoBanner } from "@/features/demo/components/DemoBanner.tsx";
import {
  openHousehold,
  type OpenHousehold,
} from "@taskhold/core/features/households/household-check.ts";
import { houseInfoQuery } from "@taskhold/core/features/house-info/house-info.queries.ts";
import { MealDock } from "@/features/meals/components/MealDock.tsx";
import { mealsQuery } from "@taskhold/core/features/meals/meals.queries.ts";
import { ShopDock } from "@/features/shopping/components/ShopDock.tsx";
import { followListPhotos } from "@taskhold/core/features/shopping/item-photos.ts";
import { fetchListsAhead } from "@taskhold/core/features/shopping/lists-ahead.ts";
import {
  isListGone,
  listQuery,
  listsQuery,
} from "@taskhold/core/features/shopping/shopping.queries.ts";
import { todayCounts, todayTasks } from "@taskhold/core/features/today/today-board.ts";
import { useTodoList } from "@taskhold/core/features/todos/todos.hooks.ts";
import { openTodoCount } from "@taskhold/core/features/todos/todo-board.ts";
import { todosQuery } from "@taskhold/core/features/todos/todos.queries.ts";
import { useToday } from "@taskhold/core/lib/use-today.ts";
import { useLiveUpdates } from "@taskhold/core/lib/live-updates.ts";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { applyShellArea, type ShellArea } from "@/lib/theme.ts";

import { AddThingSheet, useAddingThing, type AddingThing } from "./-AddThingSheet.tsx";

export const Route = createFileRoute("/_household")({
  beforeLoad: ({ context }) => {
    const { user, household } = context.viewer;
    if (!user) throw redirect({ to: "/" });
    if (!household) throw redirect({ to: "/onboarding" });
    return { user, householdId: household.id, demoEndsAt: context.viewer.demo.endsAt };
  },
  loader: async ({ context }): Promise<OpenHousehold> => {
    const { queryClient, offline, unconfirmed, householdId } = context;
    const household = await openHousehold(queryClient, { householdId, offline, unconfirmed }, () =>
      queryClient.query({ ...listsQuery(), staleTime: "static" }),
    );
    if (!household) throw new ViewerUnavailableError();
    if (household.whole) fetchOtherAreas(queryClient);
    return household;
  },
  component: HouseholdLayout,
  pendingComponent: HouseholdOpening,
});

function fetchOtherAreas(queryClient: QueryClient) {
  const missing = (queryKey: QueryKey) => !queryClient.getQueryState(queryKey);
  if (missing(choresQuery().queryKey)) void queryClient.query(choresQuery()).catch(noop);
  if (missing(mealsQuery().queryKey)) void queryClient.query(mealsQuery()).catch(noop);
  if (missing(todosQuery().queryKey)) void queryClient.query(todosQuery()).catch(noop);
  if (missing(houseInfoQuery().queryKey)) void queryClient.query(houseInfoQuery()).catch(noop);
  if (missing(tripsQuery().queryKey)) void queryClient.query(tripsQuery()).catch(noop);
  fetchListsAhead(queryClient);
  followListPhotos(queryClient);
}

function HouseholdOpening() {
  "use no memo";
  const area = useShellArea();
  useLayoutEffect(() => applyShellArea(area), [area]);
  return (
    <div className="min-h-dvh bg-canvas lg:pl-64">
      <main className="mx-auto max-w-(--page-max) px-4 sm:px-6 sm:pt-[calc(1rem+env(safe-area-inset-top))] lg:px-8 lg:pt-8">
        <PageSkeleton />
      </main>
    </div>
  );
}

function HouseholdLayout() {
  const router = useRouter();
  useLiveUpdates(() => void router.invalidate());
  const { user, demoEndsAt } = Route.useRouteContext();
  const household = Route.useLoaderData();
  const today = useToday();
  const overdue = useYourOverdue(user.id, today);
  const rail = useRailInfo(household.name, user, overdue);
  const area = useShellArea();
  const notAPage = useNotAPage();
  const addPage = area === "chores" || area === "todos" ? area : "today";
  const adding = useAddingThing(addPage);

  return (
    <HouseholdShell
      area={area}
      addButton={notAPage ? null : dockAdd(area, user, adding)}
      addLabel={area === "shop" && rail.lists.length > 0 ? "Add an item" : ADD_LABEL[area]}
      badges={{ today: overdue }}
      rail={rail}
      banner={demoEndsAt && <DemoBanner endsAt={demoEndsAt} />}
    >
      <Outlet />
      <WhatsNewToast />
      <AddThingSheet adding={adding} page={addPage} members={household.members} viewer={user} />
    </HouseholdShell>
  );
}

function useShellArea(): ShellArea {
  const matchRoute = useMatchRoute();
  if (matchRoute({ to: "/today", fuzzy: true })) return "today";
  if (matchRoute({ to: "/chores", fuzzy: true })) return "chores";
  if (matchRoute({ to: "/meals", fuzzy: true })) return "meals";
  if (matchRoute({ to: "/personal", fuzzy: true })) return "todos";
  if (matchRoute({ to: "/household", fuzzy: true }) || matchRoute({ to: "/invite", fuzzy: true })) {
    return "home";
  }
  return "shop";
}

function useNotAPage(): boolean {
  const { listId } = useParams({ strict: false });
  const { error } = useQuery({ ...listQuery(listId ?? ""), enabled: false });
  const wrongAddress = useMatches({
    select: (matches) =>
      matches.some(({ routeId, status }) => routeId === "/_household/$" || status === "notFound"),
  });
  return wrongAddress || isListGone(error);
}

const ADD_LABEL = {
  today: "Add an item, chore or to-do",
  shop: "New list",
  chores: "Add a chore",
  meals: "Plan a lunch",
  todos: "Jot a to-do",
  home: undefined,
} satisfies Record<ShellArea, string | undefined>;

function dockAdd(
  area: ShellArea,
  viewer: PersonSummary,
  { start, unfinished }: AddingThing,
): ReactNode {
  if (area === "home") return null;
  if (area === "meals") return <MealDock />;
  if (area === "shop") return <ShopDock viewer={viewer} />;
  return (
    <JotButton
      label={ADD_LABEL[area]}
      shortLabel={area === "today" ? "Add something" : undefined}
      unfinished={unfinished}
      onClick={start}
    />
  );
}

function useYourOverdue(viewerId: string, today: string): number {
  const things = { chores: useChoreList(), todos: useTodoList() };
  return todayCounts(todayTasks(things, { viewerId, today, alone: false })).overdue;
}

function useRailInfo(
  householdName: string,
  viewer: { name: string; image?: string | null },
  overdue: number,
): RailInfo {
  const { data: lists = [] } = useQuery(listsQuery());
  const todos = useTodoList();
  const toGet = lists.reduce((sum, list) => sum + list.openCount, 0);
  const openTodos = openTodoCount(todos);
  return {
    counts: {
      shop: { text: String(toGet) },
      ...(overdue > 0 && { today: { text: `${overdue} overdue`, alert: true } }),
      todos: { text: String(openTodos) },
    },
    lists: lists.map((list) => ({ id: list.id, name: list.name, count: list.openCount })),
    viewer: { name: viewer.name, image: viewer.image ?? null },
    householdName,
  };
}
