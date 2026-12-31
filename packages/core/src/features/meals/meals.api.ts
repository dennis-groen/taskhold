import { api, parseResponse, pathParam, type InferResponseType } from "../../lib/api.ts";

const meals: typeof api.meals = api.meals;

export type MealsData = InferResponseType<typeof meals.$get, 200>;
export type Meal = MealsData["meals"][number];
export type PlannedMeal = MealsData["plannedMeals"][number];
export type Cook = NonNullable<PlannedMeal["cook"]>;

export type MealChanges = { name?: string; ingredients?: string[]; note?: string | null };

export type PlanInput = {
  id: string;
  day: string;
  meal: { id: string; name: string };
  cookId: string | null;
  replaces?: string | null;
};

export async function fetchMeals(): Promise<MealsData> {
  return parseResponse(meals.$get());
}

export async function planMeal(input: PlanInput): Promise<void> {
  await parseResponse(meals.planned.$post({ json: input }));
}

export async function updatePlannedMeal(
  plannedMealId: string,
  changes: { day?: string; cookId?: string | null },
): Promise<void> {
  await parseResponse(
    meals.planned[":plannedMealId"].$patch({
      param: { plannedMealId: pathParam(plannedMealId) },
      json: changes,
    }),
  );
}

export async function deletePlannedMeal(plannedMealId: string): Promise<void> {
  await parseResponse(
    meals.planned[":plannedMealId"].$delete({ param: { plannedMealId: pathParam(plannedMealId) } }),
  );
}

export async function updateMeal(
  mealId: string,
  changes: MealChanges & { forgotten?: boolean },
): Promise<void> {
  await parseResponse(
    meals[":mealId"].$patch({ param: { mealId: pathParam(mealId) }, json: changes }),
  );
}
