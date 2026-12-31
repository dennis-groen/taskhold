import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { cookAgain } from "./cook-again.ts";
import { mealCommands } from "./meal-commands.ts";
import { mealsQuery } from "./meals.queries.ts";

export function useMeals() {
  const { data } = useSuspenseQuery(mealsQuery());
  return { ...data, ...mealCommands(useQueryClient()) };
}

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
