// Cook again: meals the household has cooked before, offered for planning a day. Worked out on the
// device from the planned meals it has (the last year's), so it works offline and follows what's
// typed. A planned meal counts as cooked once its day has passed; nobody ticks it off.
import { mealKey } from "@taskhold/api/meal-name";

import type { Meal, PlannedMeal } from "./meals.api.ts";

/** How long a meal rests after it's cooked before it's offered with nothing typed */
const REST_DAYS = 14;

type Cooked = { meal: Meal; times: number; last: string };

/**
 * The meals to offer, best first. With nothing typed: what's been cooked, most often first, leaving
 * out what was cooked in the last 14 days or is planned in `week` (its Monday). While typing: any
 * cooked meal with a word starting with what's typed, resting or not. Forgotten meals never.
 */
export function cookAgain({
  meals,
  planned,
  today,
  week,
  typed = "",
}: {
  meals: readonly Meal[];
  planned: readonly PlannedMeal[];
  today: string;
  week: string;
  typed?: string;
}): Meal[] {
  const cooked = cookedMeals(meals, planned, today);
  const wanted = mealKey(typed);
  const offered = wanted
    ? cooked.filter(({ meal }) =>
        mealKey(meal.name)
          .split(" ")
          .some((word) => word.startsWith(wanted)),
      )
    : cooked.filter(({ meal, last }) => !isResting(meal.id, last, planned, today, week));
  return offered
    .toSorted(
      (a, b) =>
        b.times - a.times || b.last.localeCompare(a.last) || a.meal.name.localeCompare(b.meal.name),
    )
    .map(({ meal }) => meal);
}

function cookedMeals(
  meals: readonly Meal[],
  planned: readonly PlannedMeal[],
  today: string,
): Cooked[] {
  const byId = new Map<string, Cooked>();
  for (const { mealId, day } of planned) {
    if (day >= today) continue;
    const meal = meals.find((candidate) => candidate.id === mealId);
    if (!meal || meal.forgotten) continue;
    const seen = byId.get(mealId);
    byId.set(mealId, {
      meal,
      times: (seen?.times ?? 0) + 1,
      last: seen && seen.last > day ? seen.last : day,
    });
  }
  return [...byId.values()];
}

function isResting(
  mealId: string,
  last: string,
  planned: readonly PlannedMeal[],
  today: string,
  week: string,
): boolean {
  const restedFrom = Temporal.PlainDate.from(today).subtract({ days: REST_DAYS }).toString();
  if (last >= restedFrom) return true;
  const weekEnd = Temporal.PlainDate.from(week).add({ days: 6 }).toString();
  return planned.some((p) => p.mealId === mealId && p.day >= week && p.day <= weekEnd);
}
