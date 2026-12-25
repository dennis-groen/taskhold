import { useQuery, type QueryClient, type QueryKey } from "@tanstack/react-query";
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
import { tripsQuery } from "@/features/away/away.queries.ts";
import { choresQuery } from "@/features/chores/chores.queries.ts";
import { useOverdueCount } from "@/features/chores/chores.hooks.ts";
import { ViewerUnavailableError } from "@/features/auth/auth.api.ts";
import { DemoBanner } from "@/features/demo/components/DemoBanner.tsx";
import { openHousehold, type OpenHousehold } from "@/features/households/household-check.ts";
import { houseInfoQuery } from "@/features/house-info/house-info.queries.ts";
import { MealDock } from "@/features/meals/components/MealDock.tsx";
import { mealsQuery } from "@/features/meals/meals.queries.ts";
import { ShopDock } from "@/features/shopping/components/ShopDock.tsx";
import { followListPhotos } from "@/features/shopping/item-photos.ts";
import { fetchListsAhead } from "@/features/shopping/lists-ahead.ts";
import { isListGone, listQuery, listsQuery } from "@/features/shopping/shopping.queries.ts";
import { NewTodoForm } from "@/features/todos/components/NewTodoForm.tsx";
import { useTodoList } from "@/features/todos/todos.hooks.ts";
import { openTodoCount } from "@/features/todos/todo-board.ts";
import { todosQuery } from "@/features/todos/todos.queries.ts";
import { useLiveUpdates } from "@/lib/live-updates.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";
import { applyShellArea, type ShellArea } from "@/lib/theme.ts";

// Pages for people who belong to a household; loads that household once for all of them
export const Route = createFileRoute("/_household")({
  beforeLoad: ({ context }) => {
    const { user, household } = context.viewer;
    if (!user) throw redirect({ to: "/" });
    if (!household) throw redirect({ to: "/onboarding" });
    // When the visitor's demo is deleted; null outside the demo
    return { user, householdId: household.id, demoEndsAt: context.viewer.demo.endsAt };
  },
  loader: async ({ context }): Promise<OpenHousehold> => {
    const { queryClient, offline, unconfirmed, householdId } = context;
    // Opened without a connection, or from the device while the API is asked who is signed in:
    // the member names kept on the device are enough for lists, chores and to-dos. Asking the API,
    // the lists come too, alongside: the sidebar shows them under Shopping, and rows arriving
    // after the first paint would push the rest of the sidebar down under the pointer. A saved
    // copy is used as it is; a failure leaves the lists to load as usual.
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

/**
 * Loads the areas not visited yet in the background, and the first lists' items, so the first tap
 * on Chores, Meals, To-dos, Away or a list opens straight away instead of waiting for the API, and
 * opens without a connection too. What's already loaded is left to refresh when its page opens.
 */
function fetchOtherAreas(queryClient: QueryClient) {
  const missing = (queryKey: QueryKey) => !queryClient.getQueryState(queryKey);
  // A failure leaves the page to load it, and to say so, when it's opened
  if (missing(choresQuery().queryKey)) void queryClient.prefetchQuery(choresQuery());
  if (missing(mealsQuery().queryKey)) void queryClient.prefetchQuery(mealsQuery());
  if (missing(todosQuery().queryKey)) void queryClient.prefetchQuery(todosQuery());
  if (missing(houseInfoQuery().queryKey)) void queryClient.prefetchQuery(houseInfoQuery());
  if (missing(tripsQuery().queryKey)) void queryClient.prefetchQuery(tripsQuery());
  fetchListsAhead(queryClient);
  followListPhotos(queryClient);
}

/** While the household itself loads there's no shell yet: the page's skeleton where it will be */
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
  // Refetches whatever another member, or another of the person's devices, just changed
  useLiveUpdates(() => void router.invalidate());
  const { user, demoEndsAt } = Route.useRouteContext();
  const household = Route.useLoaderData();
  const overdue = useOverdueCount();
  const rail = useRailInfo(household.name, user, overdue);
  const area = useShellArea();
  const notAPage = useNotAPage();
  const [adding, setAdding] = useState<AddKind | null>(null);
  // Typed into the add sheet; kept when switching between Chore and To-do
  const [name, setName] = useState("");
  const startAdding = (kind: AddKind) => {
    setName("");
    setAdding(kind);
  };

  return (
    <HouseholdShell
      area={area}
      addButton={notAPage ? null : dockAdd(area, user, startAdding)}
      // With no lists yet, Shopping's field makes the first one
      addLabel={area === "shop" && rail.lists.length > 0 ? "Add an item" : ADD_LABEL[area]}
      badges={{ chores: overdue }}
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
      />
    </HouseholdShell>
  );
}

/**
 * The area colours the app, and the dock's add field adds whatever the page is about: a chore on
 * Chores, a to-do on To-dos, a shopping item everywhere else
 */
function useShellArea(): ShellArea {
  const matchRoute = useMatchRoute();
  if (matchRoute({ to: "/chores", fuzzy: true })) return "chores";
  if (matchRoute({ to: "/meals", fuzzy: true })) return "meals";
  if (matchRoute({ to: "/personal", fuzzy: true })) return "todos";
  if (matchRoute({ to: "/household", fuzzy: true }) || matchRoute({ to: "/invite", fuzzy: true })) {
    return "home";
  }
  return "shop";
}

/** At a wrong address, or a list that's gone, there's nothing to add to */
function useNotAPage(): boolean {
  const { listId } = useParams({ strict: false });
  // Deleted while it's open: the page finds out as it asks again, this only listens
  const { error } = useQuery({ ...listQuery(listId ?? ""), enabled: false });
  const wrongAddress = useMatches({
    select: (matches) =>
      matches.some(({ routeId, status }) => routeId === "/_household/$" || status === "notFound"),
  });
  return wrongAddress || isListGone(error);
}

/** What the add field adds in each area, for the + it folds into */
const ADD_LABEL: Record<ShellArea, string | undefined> = {
  shop: "New list",
  chores: "Add a chore",
  meals: "Plan a lunch",
  todos: "Jot a to-do",
  home: undefined,
};

/**
 * The dock's add control for the area: a button that opens the add sheet, or the shopping field.
 * Null on Home, which has none: the shell leaves out the dock when it gets nothing.
 */
function dockAdd(
  area: ShellArea,
  viewer: PersonSummary,
  onAdd: (kind: AddKind) => void,
): ReactNode {
  if (area === "chores") return <JotButton label="Add a chore" onClick={() => onAdd("chore")} />;
  if (area === "todos") return <JotButton label="Jot a to-do" onClick={() => onAdd("todo")} />;
  if (area === "meals") return <MealDock />;
  if (area === "shop") return <ShopDock viewer={viewer} />;
  return null;
}

/** The sheet for a new chore or to-do, with a switch between the two that keeps the typed name */
function AddThingSheet({
  adding,
  onAdding,
  name,
  onNameChange,
  members,
  viewerId,
}: {
  adding: AddKind | null;
  onAdding: (kind: AddKind | null) => void;
  name: string;
  onNameChange: (name: string) => void;
  members: ComponentProps<typeof NewChoreForm>["members"];
  viewerId: string;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  // The sheet keeps showing what it showed while it slides away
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
        {/* Fresh choices each time it opens; the typed name carries across the switch */}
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

/**
 * What the sidebar shows on wide screens: what's left to buy (and per list), overdue chores, open
 * to-dos. Each fills in once its area has loaded.
 */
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
      ...(overdue > 0 && { chores: { text: `${overdue} overdue`, alert: true } }),
      todos: { text: String(openTodos) },
    },
    lists: lists.map((list) => ({ id: list.id, name: list.name, count: list.openCount })),
    viewer: { name: viewer.name, image: viewer.image ?? null },
    householdName,
  };
}
