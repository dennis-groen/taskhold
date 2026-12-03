import { queryOptions } from "@tanstack/react-query";

import { fetchMeals } from "./meals.api.ts";

export const mealKeys = {
  all: ["meals"] as const,
  everything: () => [...mealKeys.all, "everything"] as const,
};

// The household's meals and the last year's planned meals, as a whole: Cook again is worked out
// from them on the device. Changes from other members arrive through live updates, and React
// Query refetches when the window gets focus.
export const mealsQuery = () =>
  queryOptions({
    queryKey: mealKeys.everything(),
    queryFn: fetchMeals,
  });
