// Business rules for time away (GLOSSARY.md: Away). Any member can see the household's trips; a
// trip is set by someone on it, and only the people on it can change it. What a trip does to
// chores is chore-schedule.ts's (heldDueOn).
import type { Executor, Transaction } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import * as awayRepo from "./away.repo.ts";
import {
  alreadyAway,
  awayWithoutYou,
  daysOutOfOrder,
  implausibleToday,
  memberNotInHousehold,
  notOnThisTrip,
  overlaps,
  startsInThePast,
  tripIdTaken,
  tripLimitReached,
  tripNotFound,
} from "./away.errors.ts";
import {
  MAX_TRIP_DAYS,
  type CreateTripInput,
  type Trip,
  type UpdateTripInput,
} from "./away.schema.ts";

// Far more than a household plans ahead; it keeps one account from filling the database
const MAX_TRIPS = 50;

/**
 * Trips change when chores come due, so a change to one is announced as a change to chores too:
 * every app refetches its chores, older ones included, and sees the held due dates
 */
const writeHousehold = householdsService.householdWrites("away", "chores");

/**
 * A write to time away. Each checks the household's other trips before it writes (no one away
 * twice, the ceiling), so they take turns per household: householdWrites alone lets housemates'
 * writes run at once.
 */
function writeAway<T>(userId: string, work: (scope: HouseholdScope) => Promise<T>): Promise<T> {
  return writeHousehold(userId, async (scope) => {
    await awayRepo.holdTrips(scope.householdId, scope.tx);
    return work(scope);
  });
}

export async function getTrips(userId: string): Promise<Trip[]> {
  const household = await householdsService.getMembershipOf(userId);
  return awayRepo.findTrips(household.id);
}

/** The household's trips, for working out which chores are held */
export function findTripsOf(householdId: string, executor?: Executor): Promise<Trip[]> {
  return awayRepo.findTrips(householdId, executor);
}

export function createTrip(userId: string, input: CreateTripInput): Promise<Trip> {
  return writeAway(userId, async (scope) => {
    const { householdId, tx } = scope;
    const id = input.id ?? crypto.randomUUID();
    const ref = { householdId, tripId: id };
    const { row, created } = await createOnce({
      find: () => awayRepo.findTrip(ref, tx),
      check: async () => {
        if (!input.memberIds.includes(userId)) throw awayWithoutYou();
        if (before(input.firstDay, earliestToday())) throw startsInThePast();
        await checkTrip(scope, { id, ...input });
        if ((await awayRepo.countTrips(householdId, tx)) >= MAX_TRIPS) throw tripLimitReached();
      },
      insert: async () => {
        const inserted = await awayRepo.insertTrip(
          { id, householdId, firstDay: input.firstDay, lastDay: input.lastDay },
          tx,
        );
        if (inserted) await awayRepo.setMembers(ref, input.memberIds, tx);
        return inserted;
      },
      taken: tripIdTaken,
    });
    annotate("away", { trip_id: id, members: input.memberIds.length, retried: !created });
    if (created) scope.changed();
    return row;
  });
}

/** Moves a trip's days or changes who's on it. Only someone on it can. */
export function updateTrip(userId: string, tripId: string, edit: UpdateTripInput): Promise<Trip> {
  annotate("away", { trip_id: tripId });
  return writeAway(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, tripId };
    const current = await tripOn(scope, tripId, userId);
    const merged = {
      id: tripId,
      firstDay: edit.firstDay ?? current.firstDay,
      lastDay: edit.lastDay ?? current.lastDay,
      memberIds: edit.memberIds ?? current.memberIds,
    };
    checkEdit(current, edit, merged);
    await checkTrip(scope, merged);

    await awayRepo.updateTrip(ref, { firstDay: merged.firstDay, lastDay: merged.lastDay }, tx);
    if (edit.memberIds) await awayRepo.setMembers(ref, edit.memberIds, tx);
    scope.changed();
    const trip = await awayRepo.findTrip(ref, tx);
    if (!trip) throw tripNotFound();
    return trip;
  });
}

/**
 * Comes home early: `today` becomes the first day home. A trip that hasn't started yet goes
 * altogether, and answers null.
 */
export function endTrip(
  userId: string,
  tripId: string,
  today: Temporal.PlainDate,
): Promise<Trip | null> {
  annotate("away", { trip_id: tripId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeAway(userId, async (scope) =>
    endTripIn(scope, await tripOn(scope, tripId, userId), today),
  );
}

async function endTripIn(
  scope: HouseholdScope,
  current: Trip,
  today: Temporal.PlainDate,
): Promise<Trip | null> {
  const ref = { householdId: scope.householdId, tripId: current.id };
  if (!before(current.firstDay, today)) {
    await awayRepo.deleteTrip(ref, scope.tx);
    annotate("away", { ended: "before_it_started" });
    scope.changed();
    return null;
  }
  const yesterday = today.subtract({ days: 1 });
  if (!before(yesterday, current.lastDay)) return current;
  await awayRepo.updateTrip(ref, { lastDay: yesterday }, scope.tx);
  scope.changed();
  return { ...current, lastDay: yesterday };
}

/**
 * Comes home early alone (GLOSSARY.md: Away): the asker comes off a trip others are still on, and
 * their days away so far become a trip of their own, `ownTripId`, which it answers. Alone on the
 * trip, it's ending it. Sent again, it answers the trip it made.
 */
export function comeHomeAlone(
  userId: string,
  tripId: string,
  today: Temporal.PlainDate,
  ownTripId: string,
): Promise<Trip | null> {
  annotate("away", { trip_id: tripId, alone: true });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeAway(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, tripId };
    const own = { householdId, tripId: ownTripId };
    const current = await awayRepo.findTrip(ref, tx);
    if (!current?.memberIds.includes(userId)) {
      // Already done: the trip it made, if it made one
      const made = await awayRepo.findTrip(own, tx);
      if (made?.memberIds.includes(userId)) return made;
      throw current ? notOnThisTrip() : tripNotFound();
    }
    const others = current.memberIds.filter((id) => id !== userId);
    if (others.length === 0) return endTripIn(scope, current, today);

    await awayRepo.setMembers(ref, others, tx);
    scope.changed();
    // Not started yet: they're simply not going
    if (!before(current.firstDay, today)) return null;
    const yesterday = today.subtract({ days: 1 });
    const lastDay = before(yesterday, current.lastDay) ? yesterday : current.lastDay;
    if ((await awayRepo.countTrips(householdId, tx)) >= MAX_TRIPS) throw tripLimitReached();
    const inserted = await awayRepo.insertTrip(
      { id: ownTripId, householdId, firstDay: current.firstDay, lastDay },
      tx,
    );
    if (!inserted) throw tripIdTaken();
    await awayRepo.setMembers(own, [userId], tx);
    return { id: ownTripId, firstDay: current.firstDay, lastDay, memberIds: [userId] };
  });
}

/**
 * Takes back coming home alone: the trip it made goes, and the asker is on `tripId` again. Only
 * a trip of theirs alone that started with it, as coming home alone makes, can be folded back.
 */
export function rejoinTrip(userId: string, tripId: string, ownTripId: string): Promise<Trip> {
  annotate("away", { trip_id: tripId });
  return writeAway(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, tripId };
    const own = { householdId, tripId: ownTripId };
    const current = await awayRepo.findTrip(ref, tx);
    if (!current) throw tripNotFound();
    const made = await awayRepo.findTrip(own, tx);
    if (!made) {
      // Already taken back
      if (current.memberIds.includes(userId)) return current;
      throw notOnThisTrip();
    }
    const split =
      made.memberIds.length === 1 &&
      made.memberIds[0] === userId &&
      made.firstDay.equals(current.firstDay) &&
      !before(current.lastDay, made.lastDay);
    if (!split) throw notOnThisTrip();
    await awayRepo.deleteTrip(own, tx);
    const memberIds = [...current.memberIds, userId];
    await checkTrip(scope, { ...current, memberIds });
    await awayRepo.setMembers(ref, memberIds, tx);
    scope.changed();
    return { ...current, memberIds };
  });
}

/** Deleting a trip that's already gone, or isn't the household's, does nothing, like for chores */
export async function deleteTrip(userId: string, tripId: string): Promise<void> {
  annotate("away", { trip_id: tripId });
  await writeAway(userId, async (scope) => {
    const ref = { householdId: scope.householdId, tripId };
    const trip = await awayRepo.findTrip(ref, scope.tx);
    if (!trip) return;
    if (!trip.memberIds.includes(userId)) throw notOnThisTrip();
    if (await awayRepo.deleteTrip(ref, scope.tx)) scope.changed();
  });
}

/**
 * Whether the edit can be made. Days already past can't be rewritten: ending a trip early is
 * endTrip's, and coming off one comeHomeAlone's.
 */
function checkEdit(current: Trip, edit: UpdateTripInput, merged: Trip): void {
  // Under way: begun before today's UTC date, so in every time zone but the furthest west
  if (before(current.firstDay, Temporal.Now.plainDateISO("UTC"))) {
    const sameFirstDay = !edit.firstDay || edit.firstDay.equals(current.firstDay);
    if (!sameFirstDay || (edit.memberIds && !sameMembers(edit.memberIds, current.memberIds))) {
      throw alreadyAway();
    }
  }
  const today = earliestToday();
  const movedFirst = edit.firstDay && !edit.firstDay.equals(current.firstDay);
  if (
    (movedFirst && before(merged.firstDay, today)) ||
    (edit.lastDay && before(edit.lastDay, today))
  ) {
    throw startsInThePast();
  }
  if (before(merged.lastDay, merged.firstDay)) throw daysOutOfOrder();
  if (merged.firstDay.until(merged.lastDay).days >= MAX_TRIP_DAYS) throw daysOutOfOrder();
}

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** The trip, for someone on it */
async function tripOn(scope: HouseholdScope, tripId: string, userId: string): Promise<Trip> {
  const trip = await awayRepo.findTrip({ householdId: scope.householdId, tripId }, scope.tx);
  if (!trip) throw tripNotFound();
  if (!trip.memberIds.includes(userId)) throw notOnThisTrip();
  return trip;
}

/** Everyone on it is in the household, and on no other trip on any of its days */
async function checkTrip(scope: HouseholdScope, trip: Trip): Promise<void> {
  for (const memberId of trip.memberIds) {
    if (!(await householdsService.isMemberOf(scope.householdId, memberId, scope.tx))) {
      throw memberNotInHousehold();
    }
  }
  const others = await awayRepo.findTrips(scope.householdId, scope.tx);
  const clash = others.some(
    (other) =>
      other.id !== trip.id &&
      !before(other.lastDay, trip.firstDay) &&
      !before(trip.lastDay, other.firstDay) &&
      other.memberIds.some((id) => trip.memberIds.includes(id)),
  );
  if (clash) throw overlaps();
}

/**
 * The earliest day it can be anywhere right now: time zones run to UTC-12, so a day before the UTC
 * date. A trip can't start before it.
 */
function earliestToday(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO("UTC").subtract({ days: 1 });
}

function before(a: Temporal.PlainDate, b: Temporal.PlainDate): boolean {
  return Temporal.PlainDate.compare(a, b) < 0;
}

/** Whether the person is on a trip on `day` (their own date): they get no reminders then */
export async function isAway(userId: string, day: Temporal.PlainDate): Promise<boolean> {
  const household = await householdsService.findMembership(userId);
  if (!household) return false;
  const trips = await awayRepo.findTrips(household.id);
  return trips.some(
    (trip) =>
      trip.memberIds.includes(userId) && !before(day, trip.firstDay) && !before(trip.lastDay, day),
  );
}

/** For writing held dates into chores: trips over before `day` everywhere, and trips nobody's on */
export function findTripsEndedBefore(day: Temporal.PlainDate) {
  return awayRepo.findTripsEndedBefore(day);
}

export function deleteTrips(ids: readonly string[], tx: Transaction): Promise<void> {
  return awayRepo.deleteTrips(ids, tx);
}
