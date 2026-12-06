// A meal's fields as its form has them, and what's wrong with them, checked before the sheet
// closes so the problem shows next to its field instead of as a notice after the change fails.
// The limits are the API's (meals.schema.ts); the name check is the one the API makes.
import { mealKey } from "@taskhold/api/meal-name";

import type { FieldProblem } from "@/lib/use-field-errors.ts";
import { m } from "@/paraglide/messages.js";

/** A meal's fields as its form has them: ingredients one per line */
export type MealInput = { name: string; ingredients: string; note: string };

export type MealField = keyof MealInput;

const MAX_NAME = 60;
const MAX_INGREDIENTS = 40;
const MAX_INGREDIENT_LENGTH = 100;
const MAX_NOTE = 500;

/** One ingredient per line, blank lines left out */
export function ingredientLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The first thing to fix before saving meal `mealId`, or null when it can be saved */
export function mealInputProblem(
  input: MealInput,
  { mealId, meals }: { mealId: string; meals: readonly { id: string; name: string }[] },
): FieldProblem<MealField> | null {
  const name = input.name.trim();
  if (!name) return { field: "name", message: m.meals_name_missing() };
  if (name.length > MAX_NAME) return { field: "name", message: m.meals_name_too_long() };
  const sameName = meals.find((meal) => meal.id !== mealId && mealKey(meal.name) === mealKey(name));
  if (sameName) {
    return { field: "name", message: m.meals_name_taken({ name: sameName.name }) };
  }
  const lines = ingredientLines(input.ingredients);
  if (lines.length > MAX_INGREDIENTS) {
    return {
      field: "ingredients",
      message: m.meals_too_many_ingredients({ count: MAX_INGREDIENTS }),
    };
  }
  if (lines.some((line) => line.length > MAX_INGREDIENT_LENGTH)) {
    return { field: "ingredients", message: m.meals_ingredient_too_long() };
  }
  if (input.note.trim().length > MAX_NOTE) {
    return { field: "note", message: m.meals_note_too_long() };
  }
  return null;
}
