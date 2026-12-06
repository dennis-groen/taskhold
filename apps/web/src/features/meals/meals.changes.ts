// Every change to the household's meals (see lib/offline-changes.ts). Everything a change needs
// travels in its variables, which are saved with it on the device; their shape is part of what a
// phone may still have waiting, so change it only with care.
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
import { m } from "@/paraglide/messages.js";

/** Planning a day, with the cook as the screen shows them */
export type PlanDay = PlanInput & { cook: Cook | null };
export type MoveMeal = { id: string; day: string };
export type SetCook = { id: string; cook: Cook | null };
export type EditMeal = MealChanges & { id: string };
/** Puts a day back as it was: the planned meal it had, or nothing (clearing `clearId`) */
export type RestoreDay = { day: string; clearId: string | null; was: PlanDay | null };

const theMeals = () => mealsQuery().queryKey;

const nameOf = (data: MealsData | undefined, mealId: string) =>
  data?.meals.find((meal) => meal.id === mealId)?.name ?? m.meals_a_meal();

/** What the data looks like with `plan` on its day, and its meal brought back to Cook again */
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

/** Whether `day` has a planned meal other than the ones with these ids */
function dayHasOther(data: MealsData, day: string, ids: readonly (string | null)[]): boolean {
  return data.plannedMeals.some((planned) => planned.day === day && !ids.includes(planned.id));
}

/** The planned meal `planned` as a plan, so it can be put back */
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

// Ordered, so an undo can't reach the API before what it undoes
const restoreDay = defineChange("meals", "restore-day", {
  idempotent: true,
  ordered: true,
  send: async ({ clearId, was }: RestoreDay) => {
    if (was) await send({ ...was, replaces: clearId });
    else if (clearId) await deletePlannedMeal(clearId);
  },
  target: theMeals,
  apply: (data, { day, clearId, was }) =>
    was
      ? // A housemate's plan made meanwhile stays; the API says so (DAY_TAKEN)
        dayHasOther(data, day, [clearId, was.id])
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
  idempotent: true,
  ordered: true,
  send: (mealId: string) => updateMeal(mealId, { forgotten: false }),
  target: theMeals,
  apply: (data, mealId) => ({
    ...data,
    meals: data.meals.map((meal) => (meal.id === mealId ? { ...meal, forgotten: false } : meal)),
  }),
});

/** Moving a planned meal to another day, swapping with whatever is planned there */
const moveSpec = {
  idempotent: true,
  ordered: true,
  send: ({ id, day }: MoveMeal) => updatePlannedMeal(id, { day }),
  target: theMeals,
  describe: ({ id }: MoveMeal, data: MealsData | undefined) =>
    m.meals_change_moved({
      name: nameOf(data, data?.plannedMeals.find((planned) => planned.id === id)?.mealId ?? ""),
    }),
  apply: (data: MealsData, { id, day }: MoveMeal): MealsData => {
    const moving = data.plannedMeals.find((planned) => planned.id === id);
    if (!moving || moving.day === day) return data;
    return {
      ...data,
      plannedMeals: data.plannedMeals
        .map((planned) => {
          if (planned.id === id) return { ...planned, day };
          // Whatever was on that day swaps places with it
          if (planned.day === day) return { ...planned, day: moving.day };
          return planned;
        })
        .toSorted((a, b) => a.day.localeCompare(b.day)),
    };
  },
};

// Undo of a move: the same move, back to the day it came from
const moveBack = defineChange("meals", "move-back", moveSpec);

export const mealChanges = {
  // The planned meal's id comes from the app, so the API answers a retry with what it made
  plan: defineChange("meals", "plan", {
    idempotent: true,
    ordered: true,
    send,
    target: theMeals,
    describe: ({ meal }) => m.meals_change_planned({ name: meal.name }),
    apply: withPlan,
    undo: {
      by: restoreDay,
      // Only a plan that replaced another can be taken back: an empty day is cleared with a tap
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
    idempotent: true,
    ordered: true,
    send: ({ id, cook }: SetCook) => updatePlannedMeal(id, { cookId: cook?.id ?? null }),
    target: theMeals,
    describe: ({ cook }) =>
      cook ? m.meals_change_cook({ name: cook.name }) : m.meals_change_no_cook(),
    apply: (data, { id, cook }) => ({
      ...data,
      plannedMeals: data.plannedMeals.map((planned) =>
        planned.id === id ? { ...planned, cook } : planned,
      ),
    }),
  }),

  // A second clear does nothing, as the day is empty already
  clear: defineChange("meals", "clear", {
    idempotent: true,
    ordered: true,
    send: (id: string) => deletePlannedMeal(id),
    target: theMeals,
    describe: () => m.meals_change_cleared(),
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

  // Sends only what changed. A name another meal has is refused, and the API's message says so.
  edit: defineChange("meals", "edit", {
    idempotent: true,
    ordered: true,
    send: ({ id, ...changes }: EditMeal) => updateMeal(id, changes),
    target: theMeals,
    describe: ({ id }, data) => m.meals_change_changed({ name: nameOf(data, id) }),
    apply: (data, { id, ...changes }) => ({
      ...data,
      meals: data.meals.map((meal) => (meal.id === id ? { ...meal, ...changes } : meal)),
    }),
  }),

  forget: defineChange("meals", "forget", {
    idempotent: true,
    ordered: true,
    send: (mealId: string) => updateMeal(mealId, { forgotten: true }),
    target: theMeals,
    describe: (mealId, data) => m.meals_change_forgot({ name: nameOf(data, mealId) }),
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
