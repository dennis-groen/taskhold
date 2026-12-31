import type { QueryClient } from "@tanstack/react-query";

import { mealKey } from "@taskhold/api/meal-name";
import { moveDay, pickMeal } from "@taskhold/api/week-plan";

import { startChange } from "../../lib/offline-changes.ts";
import { platform } from "../../lib/platform.ts";

import { ingredientLines, type MealInput } from "./meal-input.ts";
import type { Cook, MealChanges, MealsData } from "./meals.api.ts";
import { mealChanges } from "./meals.changes.ts";
import { mealsQuery } from "./meals.queries.ts";

export type MealCommands = {
  plan: (day: string, name: string) => string | null;
  move: (plannedMealId: string, day: string) => void;
  setCook: (plannedMealId: string, cook: Cook | null) => void;
  clear: (plannedMealId: string) => void;
  edit: (mealId: string, input: MealInput) => void;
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
      const pick = pickMeal({
        byId: null,
        byName: data().meals.find((candidate) => mealKey(candidate.name) === mealKey(name)),
      });
      const named = pick.kind === "known" ? pick.meal : null;
      const before = plannedOn(day);
      const replaced = meal(before?.mealId);
      const vars = {
        id: platform().newId(),
        day,
        meal: { id: named?.id ?? platform().newId(), name: named?.name ?? name },
        cookId: null,
        cook: null,
      };
      if (before && named && replaced?.id === named.id) return before.id;
      startChange(
        queryClient,
        mealChanges.plan,
        vars,
        replaced && {
          message: `${vars.meal.name} instead of ${replaced.name}`,
          detail: weekday(day),
        },
      );
      return vars.id;
    },

    move: (plannedMealId, day) => {
      const moving = planned(plannedMealId);
      if (!moving) return;
      const move = moveDay(moving, day, plannedOn(day));
      if (move.kind === "unchanged") return;
      const other = meal(move.swapWith?.mealId);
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
        message: `${weekday(current.day)} cleared`,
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
        message: `${current.name} is out of Cook again`,
        detail: "Planning it again brings it back.",
      });
    },
  };
}

export function weekday(day: string): string {
  return Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
}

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
