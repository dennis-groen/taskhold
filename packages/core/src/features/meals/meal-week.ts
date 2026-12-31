import { shortDate } from "../../lib/dates.ts";

export function weekOf(day: string): string {
  const date = Temporal.PlainDate.from(day);
  return date.subtract({ days: date.dayOfWeek - 1 }).toString();
}

export function weekDays(week: string): string[] {
  const monday = Temporal.PlainDate.from(week);
  return Array.from({ length: 7 }, (_, index) => monday.add({ days: index }).toString());
}

export function shiftWeek(week: string, weeks: number): string {
  return Temporal.PlainDate.from(week).add({ weeks }).toString();
}

export function shownWeek(
  search: { week?: string; day?: string },
  today: string,
  plannedDays: readonly string[] = [],
): { week: string; day: string } {
  const week = search.week ? weekOf(search.week) : weekOf(today);
  const picked = search.day && weekDays(week).includes(search.day) ? search.day : undefined;
  return { week, day: picked ?? dayToPlan(week, today, plannedDays) };
}

export function planLabel(day: string, today: string, planned: boolean): string {
  const verb = planned ? "Change" : "Plan";
  if (day === today) return `${verb} today's lunch`;
  if (weekOf(day) !== weekOf(today)) return `${verb} lunch for ${shortDate(day)}`;
  const weekday = Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
  return `${verb} ${weekday}'s lunch`;
}

export function dayToPlan(week: string, today: string, plannedDays: readonly string[]): string {
  const days = weekDays(week);
  const from = days.includes(today) ? today : week;
  return days.find((day) => day >= from && !plannedDays.includes(day)) ?? from;
}
