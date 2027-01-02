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
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { JotButton } from "@/components/JotButton.tsx";
import { AddSheetTop, type AddKind } from "@/components/layout/AddSheet.tsx";
import { HouseholdShell, type RailInfo } from "@/components/layout/HouseholdShell.tsx";
import { Sheet, SheetContent } from "@/components/layout/Sheet.tsx";
import { PageSkeleton } from "@/components/PageSkeleton.tsx";
import { WhatsNewToast } from "@/components/WhatsNewToast.tsx";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { NewChoreForm } from "@/features/chores/components/NewChoreForm.tsx";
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
import { NewTodoForm } from "@/features/todos/components/NewTodoForm.tsx";
import { useTodoList } from "@taskhold/core/features/todos/todos.hooks.ts";
import { openTodoCount } from "@taskhold/core/features/todos/todo-board.ts";
import { todosQuery } from "@taskhold/core/features/todos/todos.queries.ts";
import { useToday } from "@taskhold/core/lib/use-today.ts";
import { useLiveUpdates } from "@taskhold/core/lib/live-updates.ts";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { applyShellArea, type ShellArea } from "@/lib/theme.ts";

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
  const [adding, setAdding] = useState<AddKind | null>(null);
  const [name, setName] = useState("");
  const startAdding = (kind: AddKind) => {
    setName("");
    setAdding(kind);
  };

  return (
    <HouseholdShell
      area={area}
      addButton={notAPage ? null : dockAdd(area, user, startAdding)}
      addLabel={area === "shop" && rail.lists.length > 0 ? "Add an item" : ADD_LABEL[area]}
      badges={{ today: overdue }}
      rail={rail}
      banner={demoEndsAt && <DemoBanner endsAt={demoEndsAt} />}
    >
      <Outlet />
      <WhatsNewToast />
      <AddThingSheet
        adding={adding}
        onAdding={setAdding}
        name={name}
        onNameChange={setName}
        members={household.members}
        viewerId={user.id}
        todoDueOn={area === "today" ? today : null}
      />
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

const ADD_LABEL: Record<ShellArea, string | undefined> = {
  today: "Add a chore or to-do",
  shop: "New list",
  chores: "Add a chore",
  meals: "Plan a lunch",
  todos: "Jot a to-do",
  home: undefined,
};

function dockAdd(
  area: ShellArea,
  viewer: PersonSummary,
  onAdd: (kind: AddKind) => void,
): ReactNode {
  if (area === "today") {
    return <JotButton label="Add a chore or to-do" onClick={() => onAdd("chore")} />;
  }
  if (area === "chores") return <JotButton label="Add a chore" onClick={() => onAdd("chore")} />;
  if (area === "todos") return <JotButton label="Jot a to-do" onClick={() => onAdd("todo")} />;
  if (area === "meals") return <MealDock />;
  if (area === "shop") return <ShopDock viewer={viewer} />;
  return null;
}

function AddThingSheet({
  adding,
  onAdding,
  name,
  onNameChange,
  members,
  viewerId,
  todoDueOn,
}: {
  adding: AddKind | null;
  onAdding: (kind: AddKind | null) => void;
  name: string;
  onNameChange: (name: string) => void;
  members: ComponentProps<typeof NewChoreForm>["members"];
  viewerId: string;
  todoDueOn: string | null;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [shownKind, setShownKind] = useState<AddKind>("chore");
  if (adding !== null && adding !== shownKind) setShownKind(adding);
  const chore = shownKind === "chore";

  return (
    <Sheet open={adding !== null} onOpenChange={(open) => !open && onAdding(null)}>
      <SheetContent initialFocus={nameRef}>
        <DrawerTitle className="sr-only">{chore ? "New chore" : "New to-do"}</DrawerTitle>
        <DrawerDescription className="sr-only">
          {chore ? "Everyone in the household sees it." : "Only you can see it."}
        </DrawerDescription>
        <AddSheetTop
          kind={shownKind}
          onKind={(kind) => {
            onAdding(kind);
            nameRef.current?.focus();
          }}
        />
        {adding !== null &&
          (chore ? (
            <NewChoreForm
              members={members}
              viewerId={viewerId}
              name={name}
              onNameChange={onNameChange}
              nameRef={nameRef}
              onAdded={() => onAdding(null)}
            />
          ) : (
            <NewTodoForm
              dueOn={todoDueOn}
              name={name}
              onNameChange={onNameChange}
              nameRef={nameRef}
              onAdded={() => onAdding(null)}
            />
          ))}
      </SheetContent>
    </Sheet>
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
