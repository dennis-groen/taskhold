import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";

import { JotButton } from "@/components/JotButton.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";

import { planLabel, shownWeek } from "../meal-week.ts";
import { mealsQuery } from "../meals.queries.ts";

/**
 * The dock's add field on Meals: opens the page's planning sheet for the day picked (the first day
 * from today with nothing planned, unless another is picked)
 */
export function MealDock() {
  const today = todayOnDevice();
  const navigate = useNavigate();
  // Not strict: the dock shows from what the shell matches, which can run ahead of (or behind) the
  // page while moving between areas
  const search = useSearch({ strict: false });
  const { data } = useQuery(mealsQuery());
  const plannedDays = data?.plannedMeals.map((planned) => planned.day) ?? [];
  const { week, day } = shownWeek({ week: search.week, day: search.day }, today, plannedDays);
  const label = planLabel(day, today, plannedDays.includes(day));

  return (
    <JotButton
      label={label}
      onClick={() =>
        void navigate({ to: "/meals", search: { week, day, plan: true }, replace: true })
      }
    />
  );
}
