import { api, parseResponse, pathParam, type InferResponseType } from "@/lib/api.ts";

const meals = api.meals;

export type MealsData = InferResponseType<typeof meals.$get, 200>;
export type Meal = MealsData["meals"][number];
export type PlannedMeal = MealsData["plannedMeals"][number];
export type Cook = NonNullable<PlannedMeal["cook"]>;

export type MealChanges = { name?: string; ingredients?: string[]; note?: string | null };

export type PlanInput = {
  /** The planned meal's id, picked here so a retry makes one */
  id: string;
  day: string;
  /** The household's meal with this name, or a new one with this id */
  meal: { id: string; name: string };
  cookId: string | null;
  /**
   * Only for an Undo putting a day back: the planned meal it may replace, or null for an empty day
   * only. The API refuses when the day has something else (DAY_TAKEN).
   */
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
