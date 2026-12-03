import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { cookAgain } from "./cook-again.ts";
import { mealCommands } from "./meal-commands.ts";
import { mealsQuery } from "./meals.queries.ts";

/**
 * The household's meals and planned meals, plus every change to them (meal-commands.ts decides
 * what each sends and says). Changes show on screen straight away and are rolled back if the API
 * rejects them.
 */
export function useMeals() {
  const { data } = useSuspenseQuery(mealsQuery());
  return { ...data, ...mealCommands(useQueryClient()) };
}

/**
 * Planning a day: Cook again for what's typed, the name of the meal planned on `day` now (which
 * planning replaces), and the plan command
 */
export function usePlanning({
  typed,
  day,
  today,
  week,
}: {
  typed: string;
  day: string;
  today: string;
  week: string;
}) {
  const { data } = useQuery(mealsQuery());
  const plannedNow = data?.plannedMeals.find((planned) => planned.day === day);
  const replacing = data?.meals.find((meal) => meal.id === plannedNow?.mealId)?.name ?? null;
  const suggestions = cookAgain({
    meals: data?.meals ?? [],
    planned: data?.plannedMeals ?? [],
    today,
    week,
    typed,
  });
  return { suggestions, replacing, plan: mealCommands(useQueryClient()).plan };
}
