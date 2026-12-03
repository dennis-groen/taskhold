import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { MealsPage } from "@/features/meals/components/MealsPage.tsx";
import type { SendToList } from "@/features/meals/components/MealSheet.tsx";
import { shownWeek } from "@/features/meals/meal-week.ts";
import { mealsQuery } from "@/features/meals/meals.queries.ts";
import { useSendLines } from "@/features/shopping/shopping.hooks.ts";
import { listsQuery } from "@/features/shopping/shopping.queries.ts";
import { today } from "@/lib/dates.ts";

const householdRoute = getRouteApi("/_household");

/** A day in the page's address, "2026-12-03", or nothing */
function dayParam(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return undefined;
  try {
    return Temporal.PlainDate.from(value).toString();
  } catch {
    return undefined;
  }
}

export const Route = createFileRoute("/_household/meals/")({
  validateSearch: (search): { week?: string; day?: string; plan?: true } => ({
    week: dayParam(search.week),
    day: dayParam(search.day),
    // The planning sheet is open, from the dock or an empty day
    plan: search.plan === true || search.plan === "true" ? true : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(mealsQuery()),
  component: MealsRoute,
});

// Meals and shopping meet here: Send to list puts a meal's ingredients on a shopping list
function MealsRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const search = Route.useSearch();
  const { data: meals } = useQuery(mealsQuery());
  const plannedDays = meals?.plannedMeals.map((planned) => planned.day) ?? [];
  const { week, day } = shownWeek(search, today(), plannedDays);
  const navigate = Route.useNavigate();
  const { data: lists = [] } = useQuery(listsQuery());
  const sendLines = useSendLines(user);
  const sendToList: SendToList = {
    lists: lists.map((list) => ({ id: list.id, name: list.name })),
    send: (list, lines) => sendLines({ listId: list.id, listName: list.name, lines }),
  };

  return (
    <MealsPage
      week={week}
      day={day}
      planning={search.plan === true}
      members={household.members}
      sendToList={sendToList}
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
