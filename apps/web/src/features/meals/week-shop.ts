// Shopping for a week in one go: which of its lunches ask for a thing. Which lunches it covers is
// the week board's (`week-board.ts`).
import type { Meal } from "./meals.api.ts";

export type ShopMeal = Pick<Meal, "name" | "ingredients">;

/** The meals that ask for any of `lines`, each named once: "Lasagne, Pumpkin soup" */
export function mealsAskingFor(lines: readonly string[], meals: readonly ShopMeal[]): string {
  const names = meals
    .filter((meal) => meal.ingredients.some((line) => lines.includes(line)))
    .map((meal) => meal.name);
  return [...new Set(names)].join(", ");
}
