// The week the meals page shows: Monday to Sunday, whatever the device's region. Days are
// "YYYY-MM-DD" strings, as the API sends them.
import { shortDate } from "@/lib/dates.ts";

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
  const verb = planned ? "Change" : "Plan";
  if (day === today) return `${verb} today's lunch`;
  if (weekOf(day) !== weekOf(today)) return `${verb} lunch for ${shortDate(day)}`;
  const weekday = Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
  return `${verb} ${weekday}'s lunch`;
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

/**
 * The days of a week as the page lists them: in the current week, days gone by fold under one row,
 * so today stays near the top as the week goes on. One day alone isn't worth folding, and another
 * week shows all its days.
 */
export function foldEarlier(
  days: readonly string[],
  today: string,
): { earlier: string[]; days: string[] } {
  const earlier = days.includes(today) ? days.filter((day) => day < today) : [];
  if (earlier.length < 2) return { earlier: [], days: [...days] };
  return { earlier, days: days.filter((day) => day >= today) };
}
