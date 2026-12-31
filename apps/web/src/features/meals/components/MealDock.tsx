import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";

import { JotButton } from "@/components/JotButton.tsx";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";

import { planLabel, shownWeek } from "@taskhold/core/features/meals/meal-week.ts";
import { mealsQuery } from "@taskhold/core/features/meals/meals.queries.ts";

export function MealDock() {
  const today = todayOnDevice();
  const navigate = useNavigate();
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
