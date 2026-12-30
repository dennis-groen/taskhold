import { mealKey } from "@taskhold/api/meal-name";

import { defineChange } from "@/lib/offline-changes.ts";

import {
  deletePlannedMeal,
  planMeal,
  updateMeal,
  updatePlannedMeal,
  type Cook,
  type Meal,
  type MealChanges,
  type MealsData,
  type PlanInput,
  type PlannedMeal,
} from "./meals.api.ts";
import { mealsQuery } from "./meals.queries.ts";

export type PlanDay = PlanInput & { cook: Cook | null };
export type MoveMeal = { id: string; day: string };
export type SetCook = { id: string; cook: Cook | null };
export type EditMeal = MealChanges & { id: string };
export type RestoreDay = { day: string; clearId: string | null; was: PlanDay | null };

const theMeals = () => mealsQuery().queryKey;

const repeatable = { idempotent: true, ordered: true, target: theMeals };

const nameOf = (data: MealsData | undefined, mealId: string) =>
  data?.meals.find((meal) => meal.id === mealId)?.name ?? "a meal";

function withPlan(data: MealsData, { id, day, meal, cook }: PlanDay): MealsData {
  const named = data.meals.find((candidate) => mealKey(candidate.name) === mealKey(meal.name));
  const mealId = named?.id ?? meal.id;
  const meals: Meal[] = named
    ? data.meals.map((candidate) =>
        candidate === named ? { ...named, forgotten: false } : candidate,
      )
    : [
        ...data.meals,
        { id: meal.id, name: meal.name, ingredients: [], note: null, forgotten: false },
      ];
  const plannedMeals: PlannedMeal[] = [
    ...data.plannedMeals.filter((planned) => planned.day !== day && planned.id !== id),
    { id, mealId, day, cook },
  ].toSorted((a, b) => a.day.localeCompare(b.day));
  return { meals, plannedMeals };
}

function dayHasOther(data: MealsData, day: string, ids: readonly (string | null)[]): boolean {
  return data.plannedMeals.some((planned) => planned.day === day && !ids.includes(planned.id));
}

export function asPlan(planned: PlannedMeal, data: MealsData | undefined): PlanDay {
  return {
    id: planned.id,
    day: planned.day,
    meal: { id: planned.mealId, name: nameOf(data, planned.mealId) },
    cookId: planned.cook?.id ?? null,
    cook: planned.cook,
  };
}

const send = ({ cook: _cook, ...input }: PlanDay) => planMeal(input);

const restoreDay = defineChange("meals", "restore-day", {
  ...repeatable,
  send: async ({ clearId, was }: RestoreDay) => {
    if (was) await send({ ...was, replaces: clearId });
    else if (clearId) await deletePlannedMeal(clearId);
  },
  apply: (data, { day, clearId, was }) =>
    was
      ? dayHasOther(data, day, [clearId, was.id])
        ? data
        : withPlan(data, was)
      : {
          ...data,
          plannedMeals: data.plannedMeals.filter(
            (planned) => planned.id !== clearId && planned.day !== day,
          ),
        },
});

const remember = defineChange("meals", "remember", {
  ...repeatable,
  send: (mealId: string) => updateMeal(mealId, { forgotten: false }),
  apply: (data, mealId) => ({
    ...data,
    meals: data.meals.map((meal) => (meal.id === mealId ? { ...meal, forgotten: false } : meal)),
  }),
});

const moveSpec = {
  ...repeatable,
  send: ({ id, day }: MoveMeal) => updatePlannedMeal(id, { day }),
  describe: ({ id }: MoveMeal, data: MealsData | undefined) =>
    `Moved ${nameOf(data, data?.plannedMeals.find((planned) => planned.id === id)?.mealId ?? "")}`,
  apply: (data: MealsData, { id, day }: MoveMeal): MealsData => {
    const moving = data.plannedMeals.find((planned) => planned.id === id);
    if (!moving || moving.day === day) return data;
    return {
      ...data,
      plannedMeals: data.plannedMeals
        .map((planned) => {
          if (planned.id === id) return { ...planned, day };
          if (planned.day === day) return { ...planned, day: moving.day };
          return planned;
        })
        .toSorted((a, b) => a.day.localeCompare(b.day)),
    };
  },
};

const moveBack = defineChange("meals", "move-back", moveSpec);

export const mealChanges = {
  plan: defineChange("meals", "plan", {
    ...repeatable,
    send,
    describe: ({ meal }) => `Planned ${meal.name}`,
    apply: withPlan,
    undo: {
      by: restoreDay,
      vars: ({ id, day }, before) => {
        const was = before?.plannedMeals.find((planned) => planned.day === day);
        return was && was.id !== id ? { day, clearId: id, was: asPlan(was, before) } : null;
      },
    },
  }),

  move: defineChange("meals", "move", {
    ...moveSpec,
    undo: {
      by: moveBack,
      vars: ({ id }, before) => {
        const from = before?.plannedMeals.find((planned) => planned.id === id)?.day;
        return from ? { id, day: from } : null;
      },
    },
  }),

  setCook: defineChange("meals", "set-cook", {
    ...repeatable,
    send: ({ id, cook }: SetCook) => updatePlannedMeal(id, { cookId: cook?.id ?? null }),
    describe: ({ cook }) => (cook ? `Made ${cook.name} the cook` : "Took off the cook"),
    apply: (data, { id, cook }) => ({
      ...data,
      plannedMeals: data.plannedMeals.map((planned) =>
        planned.id === id ? { ...planned, cook } : planned,
      ),
    }),
  }),

  clear: defineChange("meals", "clear", {
    ...repeatable,
    send: (id: string) => deletePlannedMeal(id),
    describe: () => "Cleared a day",
    apply: (data, id) => ({
      ...data,
      plannedMeals: data.plannedMeals.filter((planned) => planned.id !== id),
    }),
    undo: {
      by: restoreDay,
      vars: (id, before) => {
        const was = before?.plannedMeals.find((planned) => planned.id === id);
        return was ? { day: was.day, clearId: null, was: asPlan(was, before) } : null;
      },
    },
  }),

  edit: defineChange("meals", "edit", {
    ...repeatable,
    send: ({ id, ...changes }: EditMeal) => updateMeal(id, changes),
    describe: ({ id }, data) => `Changed ${nameOf(data, id)}`,
    apply: (data, { id, ...changes }) => ({
      ...data,
      meals: data.meals.map((meal) => (meal.id === id ? { ...meal, ...changes } : meal)),
    }),
  }),

  forget: defineChange("meals", "forget", {
    ...repeatable,
    send: (mealId: string) => updateMeal(mealId, { forgotten: true }),
    describe: (mealId, data) => `Forgot ${nameOf(data, mealId)}`,
    apply: (data, mealId) => ({
      ...data,
      meals: data.meals.map((meal) => (meal.id === mealId ? { ...meal, forgotten: true } : meal)),
    }),
    undo: { by: remember, vars: (mealId) => mealId },
  }),

  restoreDay,
  remember,
  moveBack,
};
