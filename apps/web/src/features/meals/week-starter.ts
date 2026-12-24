// The week starter: on a week with nothing planned yet, Cook again chips that fill its days one tap
// at a time, from today on. It opens when such a week comes on screen and stays while the week
// fills, so the chips don't vanish after the first tap; it closes when the week changes or no day
// is left to fill. On a wide screen it has a column of its own beside the week, so there it shows
// whenever a day is open.
import { cookAgain } from "./cook-again.ts";
import { weekDays } from "./meal-week.ts";
import type { Meal, PlannedMeal } from "./meals.api.ts";

/** Most chips at once: enough for a week, few enough to read at a glance */
const MAX_CHIPS = 6;

/** What the starter offers a week: its open days and the meals to put on them. Null without either */
export type StarterOffer = { days: string[]; chips: Meal[] };

export function starterOffer(
  week: string,
  today: string,
  { meals, plannedMeals }: { meals: readonly Meal[]; plannedMeals: readonly PlannedMeal[] },
): StarterOffer | null {
  const days = openDays(
    week,
    today,
    plannedMeals.map((planned) => planned.day),
  );
  // What's planned in this week rests, so a chip goes once its meal is on a day
  const chips = cookAgain({ meals, planned: plannedMeals, today, week }).slice(0, MAX_CHIPS);
  return days.length > 0 && chips.length > 0 ? { days, chips } : null;
}

/** The days of `week` a chip can still fill, first first: today on, with nothing planned */
export function openDays(week: string, today: string, plannedDays: readonly string[]): string[] {
  return weekDays(week).filter((day) => day >= today && !plannedDays.includes(day));
}

/**
 * The week the starter is open on after a render, or null. It opens on a week with nothing planned
 * and a day left to fill, and stays open on that week, while it fills, until no day is left.
 */
export function starterWeek(
  openOn: string | null,
  week: string,
  plannedCount: number,
  open: readonly string[],
): string | null {
  if (open.length === 0) return null;
  return openOn === week || plannedCount === 0 ? week : null;
}
