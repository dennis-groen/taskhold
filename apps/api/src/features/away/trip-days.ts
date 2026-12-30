// What happens to a trip's days (GLOSSARY.md: Away): coming home early, together or alone, taking
// that back, clashes, and which edits can be made. Plain rules on dates, free of HTTP and the
// database: away.service.ts reads the trips, carries out what these answer and announces it. The
// web app (as @taskhold/api/trip-days) predicts coming home and checks clashes with the same rules,
// in away.changes.ts and trip-rules.ts, so the phone shows what the API will answer. Time comes in
// as an argument, never read here.
//
// It imports nothing at runtime (lint enforces it), so the web app bundles only this file.
import type { Trip, UpdateTripInput } from "./away.schema.ts";

/** Long enough for any trip; it keeps one request from holding chores for ever */
export const MAX_TRIP_DAYS = 366;

type Days = { firstDay: Temporal.PlainDate; lastDay: Temporal.PlainDate };

/** Whether `person` is on `trip` on `day` (their own date): they get no reminders then */
export function isOnTripOn(trip: Trip, person: string, day: Temporal.PlainDate): boolean {
  return trip.memberIds.includes(person) && covers(trip, day);
}

/** Another trip sharing a member and a day with `trip`, or undefined. `trip` itself doesn't count. */
export function clashingTrip(trip: Trip, others: readonly Trip[]): Trip | undefined {
  return others.find(
    (other) =>
      other.id !== trip.id &&
      overlaps(trip, other) &&
      other.memberIds.some((id) => trip.memberIds.includes(id)),
  );
}

/** What coming home on `today` does to a trip: `today` is the first day home */
export type ComeHome =
  /** It hadn't started: the trip goes (together, or alone with nobody else on it) */
  | { kind: "drop" }
  /** It already ends by yesterday */
  | { kind: "unchanged" }
  | { kind: "shorten"; lastDay: Temporal.PlainDate }
  /**
   * Alone, with others on it: they stay on it, and the person's days away so far become a trip of
   * their own (null when it hadn't started: they're simply not going)
   */
  | { kind: "leave"; others: string[]; ownDays: Days | null };

/** Coming home on `today`, for everyone on the trip, or for `alone.person` only */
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

/**
 * Whether `made` is the trip coming home alone split off `trip` for `person`: theirs alone, starting
 * with it and ending no later. Only such a trip can be folded back.
 */
export function isSplitOf(made: Trip, trip: Trip, person: string): boolean {
  return (
    made.memberIds.length === 1 &&
    made.memberIds[0] === person &&
    made.firstDay.equals(trip.firstDay) &&
    !before(trip.lastDay, made.lastDay)
  );
}

/**
 * Why the edit can't be made, or null. Days already past can't be rewritten: ending a trip early
 * is coming home's. `merged` is the trip with the edit applied.
 */
export function editProblem(
  current: Trip,
  edit: UpdateTripInput,
  merged: Trip,
  utcToday: Temporal.PlainDate,
): "alreadyAway" | "startsInThePast" | "daysOutOfOrder" | null {
  // Under way: begun before today's UTC date, so in every time zone but the furthest west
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

/** Why a new trip can't start on these days, or null. Their order and length are the schema's. */
export function newTripProblem(
  input: Days,
  utcToday: Temporal.PlainDate,
): "startsInThePast" | null {
  return before(input.firstDay, earliestToday(utcToday)) ? "startsInThePast" : null;
}

/** Whether the days last longer than a trip can */
function tooLong(days: Days): boolean {
  return days.firstDay.until(days.lastDay).days >= MAX_TRIP_DAYS;
}

/** The last day away when `today` is the first day home: yesterday, or the trip's own if sooner */
function lastDayAway(trip: Trip, today: Temporal.PlainDate): Temporal.PlainDate {
  const yesterday = today.subtract({ days: 1 });
  return before(yesterday, trip.lastDay) ? yesterday : trip.lastDay;
}

/**
 * The earliest day it can be anywhere at `utcToday`: time zones run to UTC-12, so a day before the
 * UTC date. A trip can't start before it.
 */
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
