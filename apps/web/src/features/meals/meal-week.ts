// The week the meals page shows: Monday to Sunday, whatever the device's region. Days are
// "YYYY-MM-DD" strings, as the API sends them.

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
 * The week the page shows and the day picked in it, from the page's address: the current week and
 * today unless it says otherwise, and the week's Monday when the day picked isn't in it
 */
export function shownWeek(
  search: { week?: string; day?: string },
  today: string,
): { week: string; day: string } {
  const week = search.week ? weekOf(search.week) : weekOf(today);
  const days = weekDays(week);
  const day = [search.day, today].find((candidate) => candidate && days.includes(candidate));
  return { week, day: day ?? week };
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
