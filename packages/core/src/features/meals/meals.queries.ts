import { queryOptions } from "@tanstack/react-query";

import { fetchMeals } from "./meals.api.ts";

export const mealKeys = {
  all: ["meals"] as const,
  everything: () => [...mealKeys.all, "everything"] as const,
};

export const mealsQuery = () =>
  queryOptions({
    queryKey: mealKeys.everything(),
    queryFn: fetchMeals,
  });
