// The week starter: on a week with nothing planned yet, Cook again chips that fill its days one tap
// at a time, from today on. It opens when such a week comes on screen and stays while the week
// fills, so the chips don't vanish after the first tap; it closes when the week changes or no day
// is left to fill.
import { weekDays } from "./meal-week.ts";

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
