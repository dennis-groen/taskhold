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
import type { CreateTripInput, Trip, UpdateTripInput } from "./away.schema.ts";
import {
  clashingTrip,
  comeHome,
  editProblem,
  isOnTripOn,
  isSplitOf,
  newTripProblem,
} from "./trip-days.ts";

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

/** Each household's trips, by household id; one without trips is left out */
export function findTripsOfAll(
  householdIds: readonly string[],
  executor?: Executor,
): Promise<Map<string, Trip[]>> {
  return awayRepo.findTripsOfAll(householdIds, executor);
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
        if (newTripProblem(input, utcToday())) throw startsInThePast();
        await checkTrip(scope, { id, ...input });
        await checkRoom(scope);
      },
      insert: () => insertTripWithMembers(scope, { id, ...input }),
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
    const problem = editProblem(current, edit, merged, utcToday());
    if (problem) throw editErrors[problem]();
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
  const plan = comeHome(current, today);
  switch (plan.kind) {
    case "drop":
      await awayRepo.deleteTrip(ref, scope.tx);
      annotate("away", { ended: "before_it_started" });
      scope.changed();
      return null;
    case "unchanged":
      return current;
    case "shorten":
      await awayRepo.updateTrip(ref, { lastDay: plan.lastDay }, scope.tx);
      scope.changed();
      return { ...current, lastDay: plan.lastDay };
    case "leave":
      throw new Error("Coming home together never leaves others on the trip");
  }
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
    const plan = comeHome(current, today, { person: userId });
    if (plan.kind !== "leave") return endTripIn(scope, current, today);

    await awayRepo.setMembers(ref, plan.others, tx);
    scope.changed();
    // Not started yet: they're simply not going
    if (!plan.ownDays) return null;
    await checkRoom(scope);
    const mine = { id: ownTripId, ...plan.ownDays, memberIds: [userId] };
    if (!(await insertTripWithMembers(scope, mine))) throw tripIdTaken();
    return mine;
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
    if (!isSplitOf(made, current, userId)) throw notOnThisTrip();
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
    if (!(await tripOnIfAny(scope, tripId, userId))) return;
    const ref = { householdId: scope.householdId, tripId };
    if (await awayRepo.deleteTrip(ref, scope.tx)) scope.changed();
  });
}

const editErrors = { alreadyAway, startsInThePast, daysOutOfOrder };

function utcToday(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO("UTC");
}

/** The trip, for someone on it */
async function tripOn(scope: HouseholdScope, tripId: string, userId: string): Promise<Trip> {
  const trip = await tripOnIfAny(scope, tripId, userId);
  if (!trip) throw tripNotFound();
  return trip;
}

/** The trip, for someone on it, or null when the household has no such trip */
async function tripOnIfAny(
  scope: HouseholdScope,
  tripId: string,
  userId: string,
): Promise<Trip | null> {
  const trip = await awayRepo.findTrip({ householdId: scope.householdId, tripId }, scope.tx);
  if (trip && !trip.memberIds.includes(userId)) throw notOnThisTrip();
  return trip;
}

/** Everyone on it is in the household, and on no other trip on any of its days */
async function checkTrip(scope: HouseholdScope, trip: Trip): Promise<void> {
  const members = new Set(await householdsService.memberIdsOf(scope.householdId, scope.tx));
  if (!trip.memberIds.every((memberId) => members.has(memberId))) throw memberNotInHousehold();
  const others = await awayRepo.findTrips(scope.householdId, scope.tx);
  if (clashingTrip(trip, others)) throw overlaps();
}

/** The household has room for another trip */
async function checkRoom(scope: HouseholdScope): Promise<void> {
  if ((await awayRepo.countTrips(scope.householdId, scope.tx)) >= MAX_TRIPS) {
    throw tripLimitReached();
  }
}

/** Inserts the trip and who's on it; false when its id is already taken */
async function insertTripWithMembers(scope: HouseholdScope, trip: Trip): Promise<boolean> {
  const { householdId, tx } = scope;
  const { id, firstDay, lastDay, memberIds } = trip;
  const inserted = await awayRepo.insertTrip({ id, householdId, firstDay, lastDay }, tx);
  if (inserted) await awayRepo.setMembers({ householdId, tripId: id }, memberIds, tx);
  return inserted;
}

/** Which of these people are on a trip on `day` (their own date): they get no reminders then */
export async function findAway(
  people: readonly { userId: string; day: Temporal.PlainDate }[],
): Promise<Set<string>> {
  const households = await householdsService.householdIdsOf(people.map(({ userId }) => userId));
  const trips = await awayRepo.findTripsOfAll([...new Set(households.values())]);
  const away = people.filter(({ userId, day }) =>
    trips.get(households.get(userId) ?? "")?.some((trip) => isOnTripOn(trip, userId, day)),
  );
  return new Set(away.map(({ userId }) => userId));
}

/** For writing held dates into chores: trips over before `day` everywhere, and trips nobody's on */
export function findTripsEndedBefore(day: Temporal.PlainDate) {
  return awayRepo.findTripsEndedBefore(day);
}

export function deleteTrips(ids: readonly string[], tx: Transaction): Promise<void> {
  return awayRepo.deleteTrips(ids, tx);
}
