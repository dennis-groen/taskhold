// A week as the Meals page lays it out: its days and their meals, which days fold, what the week
// is called, how far the arrows go, the week starter, and the week's shop. Pure, so every rule
// about how a week is shown is read and tested in one place.
//
// The week starter: on a week with nothing planned yet, Cook again chips that fill its days one tap
// at a time, from today on. It opens when such a week comes on screen and stays while the week
// fills, so the chips don't vanish after the first tap; it closes when the week changes or no day
// is left to fill. On a wide screen it has a column of its own beside the week, so there it shows
// whenever a day is open.
import { cookAgain } from "./cook-again.ts";
import { shiftWeek, weekDays, weekOf } from "./meal-week.ts";
import type { Meal, PlannedMeal } from "./meals.api.ts";
import type { ShopMeal } from "./week-shop.ts";

type MealsData = { meals: readonly Meal[]; plannedMeals: readonly PlannedMeal[] };

export type BoardDay = { day: string; planned: PlannedMeal | undefined; meal: Meal | undefined };

/** What the starter offers a week: its open days and the meals to put on them. Null without either */
export type StarterOffer = { days: string[]; chips: Meal[] };

export type WeekBoard = {
  /** Monday to Sunday */
  days: BoardDay[];
  /** This week's days gone by, folded under one row */
  earlier: BoardDay[];
  /** The days listed as they are */
  shown: BoardDay[];
  /** Lunches planned in the week */
  plannedCount: number;
  /** Lunches planned among the folded days */
  earlierPlanned: number;
  /** "This week", "Next week", "Last week", or "7–13 Dec" */
  label: string;
  /** The label in a sentence: "Shop for this week", "Shop for 7–13 Dec" */
  name: string;
  /** Two or more weeks from this one, where the label takes you back to it */
  farFromNow: boolean;
  /** Whether the week before has a day kept */
  canGoBack: boolean;
  /** Whether the week after has a day that can be planned */
  canGoOn: boolean;
  offer: StarterOffer | null;
  /** The week the starter is open on after this render, or null: feed it to the next board */
  starterOn: string | null;
  /** The lunches still to come that have ingredients to buy */
  lunches: ShopMeal[];
  /** What stands where the week's shop would, beside the week on a wide screen */
  noShop: string;
};

/** Most chips at once: enough for a week, few enough to read at a glance */
const MAX_CHIPS = 6;

/** How far either side of today lunches are kept and can be planned */
const DAYS_KEPT = 365;

/**
 * The week starting on the Monday `week`, as the page shows it on `today`. `starterOn` is the
 * previous board's, so the starter stays open while the week fills.
 */
export function weekBoard(
  week: string,
  today: string,
  data: MealsData,
  starterOn: string | null,
): WeekBoard {
  const days = weekDays(week).map((day) => boardDay(day, data));
  const plannedCount = days.filter((day) => day.planned).length;
  const { earlier, shown } = foldEarlier(days, today);
  const weeks = weeksFrom(today, week);
  const label = weekLabel(week, weeks);
  const farFromNow = Math.abs(weeks) > 1;
  const offer = starterOffer(week, today, days, data);
  const lunches = lunchesToShopFor(days, today);
  return {
    days,
    earlier,
    shown,
    plannedCount,
    earlierPlanned: earlier.filter((day) => day.planned).length,
    label,
    name: farFromNow ? label : label.toLowerCase(),
    farFromNow,
    canGoBack: canShowWeek(shiftWeek(week, -1), today),
    canGoOn: canShowWeek(shiftWeek(week, 1), today),
    offer,
    starterOn: starterWeek(starterOn, week, plannedCount, offer?.days ?? []),
    lunches,
    noShop: noShopText(days, today, lunches.length),
  };
}

/** The meal planned on `day` in any week, for MealSheet's move targets */
export function mealOn(day: string, data: MealsData): Meal | undefined {
  return boardDay(day, data).meal;
}

function boardDay(day: string, { meals, plannedMeals }: MealsData): BoardDay {
  const planned = plannedMeals.find((candidate) => candidate.day === day);
  const meal = planned ? meals.find((candidate) => candidate.id === planned.mealId) : undefined;
  return { day, planned, meal };
}

/**
 * In the current week, days gone by fold under one row, so today stays near the top as the week
 * goes on. One day alone isn't worth folding, and another week shows all its days.
 */
function foldEarlier(
  days: readonly BoardDay[],
  today: string,
): { earlier: BoardDay[]; shown: BoardDay[] } {
  const inWeek = days.some(({ day }) => day === today);
  const earlier = inWeek ? days.filter(({ day }) => day < today) : [];
  if (earlier.length < 2) return { earlier: [], shown: [...days] };
  return { earlier, shown: days.filter(({ day }) => day >= today) };
}

/** Whether the week `week` (its Monday) has a day within a year of today */
function canShowWeek(week: string, today: string): boolean {
  const date = Temporal.PlainDate.from(today);
  const first = date.subtract({ days: DAYS_KEPT }).toString();
  const last = date.add({ days: DAYS_KEPT }).toString();
  return weekDays(week).some((day) => day >= first && day <= last);
}

/** Whole weeks from this week to `week`: negative for weeks before */
function weeksFrom(today: string, week: string): number {
  return Temporal.PlainDate.from(weekOf(today)).until(week, { largestUnit: "days" }).days / 7;
}

function weekLabel(week: string, weeks: number): string {
  if (weeks === 0) return "This week";
  if (weeks === 1) return "Next week";
  if (weeks === -1) return "Last week";
  const monday = Temporal.PlainDate.from(week);
  const sunday = monday.add({ days: 6 });
  // "16–22 Nov", or "30 Nov – 6 Dec" across two months
  if (monday.month === sunday.month) return `${monday.day}–${dayMonth(sunday)}`;
  return `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

/** "7 Dec" */
function dayMonth(date: Temporal.PlainDate): string {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short" });
}

function starterOffer(
  week: string,
  today: string,
  days: readonly BoardDay[],
  { meals, plannedMeals }: MealsData,
): StarterOffer | null {
  const open = openDays(days, today);
  // What's planned in this week rests, so a chip goes once its meal is on a day
  const chips = cookAgain({ meals, planned: plannedMeals, today, week }).slice(0, MAX_CHIPS);
  return open.length > 0 && chips.length > 0 ? { days: open, chips } : null;
}

/** The days a chip can still fill, first first: today on, with nothing planned */
function openDays(days: readonly BoardDay[], today: string): string[] {
  return days.filter(({ day, planned }) => day >= today && !planned).map(({ day }) => day);
}

/**
 * The week the starter is open on after a render, or null. It opens on a week with nothing planned
 * and a day left to fill, and stays open on that week, while it fills, until no day is left.
 */
function starterWeek(
  openOn: string | null,
  week: string,
  plannedCount: number,
  open: readonly string[],
): string | null {
  if (open.length === 0) return null;
  return openOn === week || plannedCount === 0 ? week : null;
}

/**
 * The lunches of `days` still to come, today's included, that have ingredients to buy, in the
 * order they're eaten. A meal planned twice is there twice, since it's cooked twice.
 */
function lunchesToShopFor(days: readonly BoardDay[], today: string): ShopMeal[] {
  return days
    .filter(({ day }) => day >= today)
    .flatMap(({ meal }) =>
      meal && meal.ingredients.length > 0
        ? [{ name: meal.name, ingredients: meal.ingredients }]
        : [],
    );
}

function noShopText(days: readonly BoardDay[], today: string, lunchesToShop: number): string {
  if (days.every(({ day }) => day < today))
    return "This week has gone by. Its lunches come back under Cook again.";
  return lunchesToShop > 0
    ? "Make a shopping list, and the week's ingredients can go on it in one go."
    : "Plan lunches with ingredients, and you can shop for them all from here.";
}
