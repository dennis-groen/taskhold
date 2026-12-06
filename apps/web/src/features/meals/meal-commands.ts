// What each thing a person does to the household's meals sends, and what the toast after it says.
// Each reads the meals on the device, does nothing when there's nothing to act on, and runs the
// change (meals.changes.ts). The hooks only hand it the QueryClient; components only show the
// outcome.
import type { QueryClient } from "@tanstack/react-query";

import { mealKey } from "@taskhold/api/meal-name";

import { startChange } from "@/lib/offline-changes.ts";

import { ingredientLines, type MealInput } from "./meal-input.ts";
import type { Cook, MealChanges, MealsData } from "./meals.api.ts";
import { mealChanges } from "./meals.changes.ts";
import { mealsQuery } from "./meals.queries.ts";
import { m } from "@/paraglide/messages.js";

export type MealCommands = {
  /**
   * Plans `day`'s lunch: the household's meal called `name`, or a new one. Offers Undo when it
   * takes another meal's place. Returns the planned meal's id, or null for an empty name.
   */
  plan: (day: string, name: string) => string | null;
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
      if (!name) return null;
      const named = data().meals.find((candidate) => mealKey(candidate.name) === mealKey(name));
      const before = plannedOn(day);
      const replaced = meal(before?.mealId);
      const vars = {
        id: crypto.randomUUID(),
        day,
        meal: { id: named?.id ?? crypto.randomUUID(), name: named?.name ?? name },
        cookId: null,
        cook: null,
      };
      if (before && named && replaced?.id === named.id) return before.id;
      startChange(
        queryClient,
        mealChanges.plan,
        vars,
        replaced && {
          message: m.meals_instead_of({ name: vars.meal.name, replaced: replaced.name }),
          detail: weekday(day),
        },
      );
      return vars.id;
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
          message: m.meals_moved_to({
            name: meal(moving.mealId)?.name ?? m.meals_lunch(),
            day: weekday(day),
          }),
          detail: other && m.meals_moved_to({ name: other.name, day: weekday(moving.day) }),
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
        message: m.meals_day_cleared({ day: weekday(current.day) }),
        detail: meal(current.mealId)?.name,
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
        message: m.meals_forgotten({ name: current.name }),
        detail: m.meals_forgotten_detail(),
      });
    },
  };
}

/** "Tuesday" */
export function weekday(day: string): string {
  return Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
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
