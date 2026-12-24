// Shopping for a week in one go: which lunches it covers, and which of them ask for a thing.
import type { Meal, PlannedMeal } from "./meals.api.ts";

export type ShopMeal = Pick<Meal, "name" | "ingredients">;

/**
 * The lunches of `days` still to come, today's included, that have ingredients to buy, in the
 * order they're eaten. A meal planned twice is there twice, since it's cooked twice.
 */
export function lunchesToShopFor(
  days: readonly string[],
  today: string,
  { meals, plannedMeals }: { meals: readonly Meal[]; plannedMeals: readonly PlannedMeal[] },
): ShopMeal[] {
  return days
    .filter((day) => day >= today)
    .flatMap((day) => {
      const planned = plannedMeals.find((candidate) => candidate.day === day);
      const meal = meals.find((candidate) => candidate.id === planned?.mealId);
      return meal && meal.ingredients.length > 0
        ? [{ name: meal.name, ingredients: meal.ingredients }]
        : [];
    });
}

/** The meals that ask for any of `lines`, each named once: "Lasagne, Pumpkin soup" */
export function mealsAskingFor(lines: readonly string[], meals: readonly ShopMeal[]): string {
  const names = meals
    .filter((meal) => meal.ingredients.some((line) => lines.includes(line)))
    .map((meal) => meal.name);
  return [...new Set(names)].join(", ");
}

/** What stands where the week's shop would, beside the week on a wide screen */
export function noShopText(days: readonly string[], today: string, lunchesToShop: number): string {
  if (days.every((day) => day < today))
    return "This week has gone by. Its lunches come back under Cook again.";
  return lunchesToShop > 0
    ? "Make a shopping list, and the week's ingredients can go on it in one go."
    : "Plan lunches with ingredients, and you can shop for them all from here.";
}
