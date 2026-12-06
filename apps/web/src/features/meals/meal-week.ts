// The week the meals page shows: Monday to Sunday, whatever the device's region. Days are
// "YYYY-MM-DD" strings, as the API sends them.
import { shortDate } from "@/lib/dates.ts";
import { m } from "@/paraglide/messages.js";

/** The Monday of the week `day` is in */
export function weekOf(day: string): string {
  const date = Temporal.PlainDate.from(day);
  return date.subtract({ days: date.dayOfWeek - 1 }).toString();
}

/** The seven days of the week starting on the Monday `week` */
export function weekDays(week: string): string[] {
  const monday = Temporal.PlainDate.from(week);
  return Array.from({ length: 7 }, (_, index) => monday.add({ days: index }).toString());
}

/** The Monday `weeks` weeks before or after `week` */
export function shiftWeek(week: string, weeks: number): string {
  return Temporal.PlainDate.from(week).add({ weeks }).toString();
}

/**
 * The week the page shows and the day picked in it, from the page's address: the current week
 * unless it says otherwise, and the day it picks, else the week's first day with nothing planned
 * (`dayToPlan`)
 */
export function shownWeek(
  search: { week?: string; day?: string },
  today: string,
  plannedDays: readonly string[] = [],
): { week: string; day: string } {
  const week = search.week ? weekOf(search.week) : weekOf(today);
  const picked = search.day && weekDays(week).includes(search.day) ? search.day : undefined;
  return { week, day: picked ?? dayToPlan(week, today, plannedDays) };
}

/**
 * What the dock's field says for `day`: "Plan today's lunch", "Plan Saturday's lunch" in this
 * week, "Plan lunch for Mon 7 Dec" in another, and "Change …" when the day has a meal
 */
export function planLabel(day: string, today: string, planned: boolean): string {
  if (day === today) return planned ? m.meals_change_today() : m.meals_plan_today();
  if (weekOf(day) !== weekOf(today)) {
    const date = shortDate(day);
    return planned ? m.meals_change_for({ date }) : m.meals_plan_for({ date });
  }
  const weekday = Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
  return planned ? m.meals_change_weekday({ weekday }) : m.meals_plan_weekday({ weekday });
}

/** How far either side of today lunches are kept and can be planned (the API's limit too) */
const DAYS_KEPT = 365;

/** Whether the week `week` (its Monday) has a day within a year of today */
export function canShowWeek(week: string, today: string): boolean {
  const date = Temporal.PlainDate.from(today);
  const first = date.subtract({ days: DAYS_KEPT }).toString();
  const last = date.add({ days: DAYS_KEPT }).toString();
  return weekDays(week).some((day) => day >= first && day <= last);
}

/**
 * The day the dock plans when another week comes on screen: the first one with nothing planned,
 * from today on in the current week. With every day planned, today in the current week and the
 * Monday in any other.
 */
export function dayToPlan(week: string, today: string, plannedDays: readonly string[]): string {
  const days = weekDays(week);
  const from = days.includes(today) ? today : week;
  return days.find((day) => day >= from && !plannedDays.includes(day)) ?? from;
}
