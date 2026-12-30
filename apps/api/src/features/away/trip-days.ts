import type { Trip, UpdateTripInput } from "./away.schema.ts";

export const MAX_TRIP_DAYS = 366;

type Days = { firstDay: Temporal.PlainDate; lastDay: Temporal.PlainDate };

export function isOnTripOn(trip: Trip, person: string, day: Temporal.PlainDate): boolean {
  return trip.memberIds.includes(person) && covers(trip, day);
}

export function clashingTrip(trip: Trip, others: readonly Trip[]): Trip | undefined {
  return others.find(
    (other) =>
      other.id !== trip.id &&
      overlaps(trip, other) &&
      other.memberIds.some((id) => trip.memberIds.includes(id)),
  );
}

export type ComeHome =
  | { kind: "drop" }
  | { kind: "unchanged" }
  | { kind: "shorten"; lastDay: Temporal.PlainDate }
  | { kind: "leave"; others: string[]; ownDays: Days | null };

export function comeHome(
  trip: Trip,
  today: Temporal.PlainDate,
  alone?: { person: string },
): ComeHome {
  const others = alone ? trip.memberIds.filter((id) => id !== alone.person) : [];
  const started = before(trip.firstDay, today);
  const lastDay = lastDayAway(trip, today);
  if (others.length > 0) {
    return {
      kind: "leave",
      others,
      ownDays: started ? { firstDay: trip.firstDay, lastDay } : null,
    };
  }
  if (!started) return { kind: "drop" };
  if (lastDay.equals(trip.lastDay)) return { kind: "unchanged" };
  return { kind: "shorten", lastDay };
}

export function isSplitOf(made: Trip, trip: Trip, person: string): boolean {
  return (
    made.memberIds.length === 1 &&
    made.memberIds[0] === person &&
    made.firstDay.equals(trip.firstDay) &&
    !before(trip.lastDay, made.lastDay)
  );
}

export function editProblem(
  current: Trip,
  edit: UpdateTripInput,
  merged: Trip,
  utcToday: Temporal.PlainDate,
): "alreadyAway" | "startsInThePast" | "daysOutOfOrder" | null {
  if (before(current.firstDay, utcToday)) {
    const sameFirstDay = !edit.firstDay || edit.firstDay.equals(current.firstDay);
    if (!sameFirstDay || (edit.memberIds && !sameMembers(edit.memberIds, current.memberIds))) {
      return "alreadyAway";
    }
  }
  const earliest = earliestToday(utcToday);
  const movedFirst = edit.firstDay && !edit.firstDay.equals(current.firstDay);
  if (
    (movedFirst && before(merged.firstDay, earliest)) ||
    (edit.lastDay && before(edit.lastDay, earliest))
  ) {
    return "startsInThePast";
  }
  if (before(merged.lastDay, merged.firstDay) || tooLong(merged)) return "daysOutOfOrder";
  return null;
}

export function newTripProblem(
  input: Days,
  utcToday: Temporal.PlainDate,
): "startsInThePast" | null {
  return before(input.firstDay, earliestToday(utcToday)) ? "startsInThePast" : null;
}

function tooLong(days: Days): boolean {
  return days.firstDay.until(days.lastDay).days >= MAX_TRIP_DAYS;
}

function lastDayAway(trip: Trip, today: Temporal.PlainDate): Temporal.PlainDate {
  const yesterday = today.subtract({ days: 1 });
  return before(yesterday, trip.lastDay) ? yesterday : trip.lastDay;
}

function earliestToday(utcToday: Temporal.PlainDate): Temporal.PlainDate {
  return utcToday.subtract({ days: 1 });
}

function covers(days: Days, day: Temporal.PlainDate): boolean {
  return !before(day, days.firstDay) && !before(days.lastDay, day);
}

function overlaps(a: Days, b: Days): boolean {
  return !before(b.lastDay, a.firstDay) && !before(a.lastDay, b.firstDay);
}

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

function before(a: Temporal.PlainDate, b: Temporal.PlainDate): boolean {
  return Temporal.PlainDate.compare(a, b) < 0;
}
