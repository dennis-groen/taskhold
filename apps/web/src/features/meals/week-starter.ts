// The week starter: on a week with nothing planned yet, Cook again chips that fill its days one tap
// at a time, from today on. It opens when such a week comes on screen and stays while the week
// fills, so the chips don't vanish after the first tap; it closes when the week changes or no day
// is left to fill.
import { weekDays } from "./meal-week.ts";

export type WeekStarter = { week: string; open: boolean };

/** The days of `week` a chip can still fill, first first: today on, with nothing planned */
export function openDays(week: string, today: string, plannedDays: readonly string[]): string[] {
  return weekDays(week).filter((day) => day >= today && !plannedDays.includes(day));
}

/**
 * The starter after a render: a week that comes on screen opens it only if nothing in it is
 * planned and a day is left to fill; the same week keeps it open until no day is left.
 */
export function nextStarter(
  starter: WeekStarter | null,
  week: string,
  plannedCount: number,
  open: readonly string[],
): WeekStarter {
  if (starter?.week !== week) return { week, open: plannedCount === 0 && open.length > 0 };
  return { week, open: starter.open && open.length > 0 };
}
