// Business rules for time away (GLOSSARY.md: Away). Any member can see the household's trips; a
// trip is set by someone on it, and only the people on it can change it. What a trip does to
// chores is chore-schedule.ts's (heldDueOn).
import type { Transaction } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import { couldBeToday } from "../chores/client-today.ts";
import { implausibleToday } from "../chores/chores.errors.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import * as awayRepo from "./away.repo.ts";
import {
  awayWithoutYou,
  daysOutOfOrder,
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
const writeAway = householdsService.householdWrites("away", "chores");

export async function getTrips(userId: string): Promise<Trip[]> {
  const household = await householdsService.getMembershipOf(userId);
  return awayRepo.findTrips(household.id);
}

/** The household's trips, for working out which chores are held */
export function findTripsOf(householdId: string): Promise<Trip[]> {
  return awayRepo.findTrips(householdId);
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
    // Days already past can't be rewritten: ending a trip early is endTrip's
    const today = earliestToday();
    if (
      (edit.firstDay && !edit.firstDay.equals(current.firstDay) && before(edit.firstDay, today)) ||
      (edit.lastDay && before(edit.lastDay, today))
    ) {
      throw startsInThePast();
    }
    if (before(merged.lastDay, merged.firstDay)) throw daysOutOfOrder();
    if (merged.firstDay.until(merged.lastDay).days >= MAX_TRIP_DAYS) throw daysOutOfOrder();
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
  return writeAway(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, tripId };
    const current = await tripOn(scope, tripId, userId);
    if (!before(current.firstDay, today)) {
      await awayRepo.deleteTrip(ref, tx);
      annotate("away", { ended: "before_it_started" });
      scope.changed();
      return null;
    }
    const yesterday = today.subtract({ days: 1 });
    if (before(yesterday, current.lastDay)) {
      await awayRepo.updateTrip(ref, { lastDay: yesterday }, tx);
      scope.changed();
    }
    return {
      ...current,
      lastDay: before(yesterday, current.lastDay) ? yesterday : current.lastDay,
    };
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
