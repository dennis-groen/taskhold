// What each thing a person does to the household's meals sends, and what the toast after it says.
// Each reads the meals on the device, does nothing when there's nothing to act on, and runs the
// change (meals.changes.ts). The hooks only hand it the QueryClient; components only show the
// outcome.
import type { QueryClient } from "@tanstack/react-query";

import { mealKey } from "@taskhold/api/meal-name";

import { startChange } from "@/lib/offline-changes.ts";

import type { Cook, MealChanges, MealsData } from "./meals.api.ts";
import { mealChanges } from "./meals.changes.ts";
import { mealsQuery } from "./meals.queries.ts";

/** A meal's fields as its sheet has them: ingredients one per line */
export type MealInput = { name: string; ingredients: string; note: string };

export type MealCommands = {
  /**
   * Plans `day`'s lunch: the household's meal called `name`, or a new one. Offers Undo when it
   * takes another meal's place.
   */
  plan: (day: string, name: string) => void;
  /** Moves it to `day`, swapping with whatever is planned there, with Undo */
  move: (plannedMealId: string, day: string) => void;
  setCook: (plannedMealId: string, cook: Cook | null) => void;
  /** Clears its day, with Undo. The meal stays. */
  clear: (plannedMealId: string) => void;
  /** Sends only what's different from the meal, and nothing when nothing is */
  edit: (mealId: string, input: MealInput) => void;
  /** Takes it out of Cook again, with Undo */
  forget: (mealId: string) => void;
};

export function mealCommands(queryClient: QueryClient): MealCommands {
  const data = (): MealsData =>
    queryClient.getQueryData(mealsQuery().queryKey) ?? { meals: [], plannedMeals: [] };
  const meal = (mealId: string | undefined) =>
    data().meals.find((candidate) => candidate.id === mealId);
  const planned = (id: string) => data().plannedMeals.find((candidate) => candidate.id === id);
  const plannedOn = (day: string) => data().plannedMeals.find((candidate) => candidate.day === day);

  return {
    plan: (day, typed) => {
      const name = typed.trim();
      if (!name) return;
      const named = data().meals.find((candidate) => mealKey(candidate.name) === mealKey(name));
      const replaced = meal(plannedOn(day)?.mealId);
      const vars = {
        id: crypto.randomUUID(),
        day,
        meal: { id: named?.id ?? crypto.randomUUID(), name: named?.name ?? name },
        cookId: null,
        cook: null,
      };
      if (replaced?.id === named?.id && named) return;
      startChange(
        queryClient,
        mealChanges.plan,
        vars,
        replaced && {
          message: `${vars.meal.name} instead of ${replaced.name}`,
          detail: weekday(day),
        },
      );
    },

    move: (plannedMealId, day) => {
      const moving = planned(plannedMealId);
      if (!moving || moving.day === day) return;
      const other = meal(plannedOn(day)?.mealId);
      startChange(
        queryClient,
        mealChanges.move,
        { id: plannedMealId, day },
        {
          message: `${meal(moving.mealId)?.name ?? "Lunch"} moved to ${weekday(day)}`,
          detail: other && `${other.name} moved to ${weekday(moving.day)}`,
        },
      );
    },

    setCook: (plannedMealId, cook) => {
      const current = planned(plannedMealId);
      if (!current || current.cook?.id === cook?.id) return;
      startChange(queryClient, mealChanges.setCook, { id: plannedMealId, cook });
    },

    clear: (plannedMealId) => {
      const current = planned(plannedMealId);
      if (!current) return;
      startChange(queryClient, mealChanges.clear, plannedMealId, {
        message: `${meal(current.mealId)?.name ?? "Lunch"} taken off ${weekday(current.day)}`,
      });
    },

    edit: (mealId, input) => {
      const current = meal(mealId);
      if (!current) return;
      const changes = changedFields(current, input);
      if (Object.keys(changes).length === 0) return;
      startChange(queryClient, mealChanges.edit, { id: mealId, ...changes });
    },

    forget: (mealId) => {
      const current = meal(mealId);
      if (!current || current.forgotten) return;
      startChange(queryClient, mealChanges.forget, mealId, {
        message: `Forgot ${current.name}`,
        detail: "Planning it again brings it back.",
      });
    },
  };
}

/** "Tuesday" */
export function weekday(day: string): string {
  return Temporal.PlainDate.from(day).toLocaleString("en", { weekday: "long" });
}

/** One ingredient per line, blank lines left out */
export function ingredientLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Only what's different from the meal, so an edit from another device to the rest stays */
function changedFields(
  current: { name: string; ingredients: string[]; note: string | null },
  input: MealInput,
): MealChanges {
  const name = input.name.trim();
  const ingredients = ingredientLines(input.ingredients);
  const note = input.note.trim() || null;
  return {
    ...(name && name !== current.name && { name }),
    ...(ingredients.join("\n") !== current.ingredients.join("\n") && { ingredients }),
    ...(note !== current.note && { note }),
  };
}
