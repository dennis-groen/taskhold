import { cookAgain } from "./cook-again.ts";
import { shiftWeek, weekDays, weekOf } from "./meal-week.ts";
import type { Meal, PlannedMeal } from "./meals.api.ts";
import type { ShopMeal } from "./meal-send.ts";

type MealsData = { meals: readonly Meal[]; plannedMeals: readonly PlannedMeal[] };

export type BoardDay = { day: string; planned: PlannedMeal | undefined; meal: Meal | undefined };

export type StarterOffer = { days: string[]; chips: Meal[] };

export type WeekBoard = {
  days: BoardDay[];
  earlier: BoardDay[];
  shown: BoardDay[];
  plannedCount: number;
  earlierPlanned: number;
  label: string;
  name: string;
  farFromNow: boolean;
  canGoBack: boolean;
  canGoOn: boolean;
  offer: StarterOffer | null;
  starterOn: string | null;
  lunches: ShopMeal[];
  noShop: string;
};

const MAX_CHIPS = 6;

const DAYS_KEPT = 365;

export function weekBoard(
  week: string,
  today: string,
  data: MealsData,
  starterOn: string | null,
): WeekBoard {
  const days = weekDays(week).map((day) => boardDay(day, data));
  const plannedCount = lunchesPlanned(week, data);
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

export function lunchesPlanned(week: string, { plannedMeals }: MealsData): number {
  const days = new Set(weekDays(week));
  return plannedMeals.filter(({ day }) => days.has(day)).length;
}

export function mealOn(day: string, data: MealsData): Meal | undefined {
  return boardDay(day, data).meal;
}

function boardDay(day: string, { meals, plannedMeals }: MealsData): BoardDay {
  const planned = plannedMeals.find((candidate) => candidate.day === day);
  const meal = planned ? meals.find((candidate) => candidate.id === planned.mealId) : undefined;
  return { day, planned, meal };
}

function foldEarlier(
  days: readonly BoardDay[],
  today: string,
): { earlier: BoardDay[]; shown: BoardDay[] } {
  const inWeek = days.some(({ day }) => day === today);
  const earlier = inWeek ? days.filter(({ day }) => day < today) : [];
  if (earlier.length < 2) return { earlier: [], shown: [...days] };
  return { earlier, shown: days.filter(({ day }) => day >= today) };
}

function canShowWeek(week: string, today: string): boolean {
  const date = Temporal.PlainDate.from(today);
  const first = date.subtract({ days: DAYS_KEPT }).toString();
  const last = date.add({ days: DAYS_KEPT }).toString();
  return weekDays(week).some((day) => day >= first && day <= last);
}

function weeksFrom(today: string, week: string): number {
  return Temporal.PlainDate.from(weekOf(today)).until(week, { largestUnit: "days" }).days / 7;
}

function weekLabel(week: string, weeks: number): string {
  if (weeks === 0) return "This week";
  if (weeks === 1) return "Next week";
  if (weeks === -1) return "Last week";
  const monday = Temporal.PlainDate.from(week);
  const sunday = monday.add({ days: 6 });
  if (monday.month === sunday.month) return `${monday.day}–${dayMonth(sunday)}`;
  return `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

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
  const chips = cookAgain({ meals, planned: plannedMeals, today, week }).slice(0, MAX_CHIPS);
  return open.length > 0 && chips.length > 0 ? { days: open, chips } : null;
}

function openDays(days: readonly BoardDay[], today: string): string[] {
  return days.filter(({ day, planned }) => day >= today && !planned).map(({ day }) => day);
}

function starterWeek(
  openOn: string | null,
  week: string,
  plannedCount: number,
  open: readonly string[],
): string | null {
  if (open.length === 0) return null;
  return openOn === week || plannedCount === 0 ? week : null;
}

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
