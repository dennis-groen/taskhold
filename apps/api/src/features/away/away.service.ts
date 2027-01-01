import { noTransaction, type Executor, type Transaction } from "../../db/db.ts";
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

const MAX_TRIPS = 50;

const writeHousehold = householdsService.householdWrites("away", "chores");

function writeAway<T>(userId: string, work: (scope: HouseholdScope) => Promise<T>): Promise<T> {
  return writeHousehold(userId, async (scope) => {
    await awayRepo.holdTrips(scope.householdId, scope.tx);
    return work(scope);
  });
}

export async function getTrips(userId: string): Promise<Trip[]> {
  const household = await householdsService.getMembershipOf(userId);
  return awayRepo.findTrips(household.id, noTransaction);
}

export function findTripsOf(householdId: string, executor: Executor): Promise<Trip[]> {
  return awayRepo.findTrips(householdId, executor);
}

export function findTripsOfAll(
  householdIds: readonly string[],
  executor: Executor,
): Promise<Map<string, Trip[]>> {
  return awayRepo.findTripsOfAll(householdIds, executor);
}

export function createTrip(userId: string, input: CreateTripInput): Promise<Trip> {
  return writeHousehold(userId, async (scope) => {
    const { householdId, tx } = scope;
    const id = input.id ?? crypto.randomUUID();
    const ref = { householdId, tripId: id };
    const { row, created } = await createOnce({
      hold: () => awayRepo.holdTrips(householdId, tx),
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
      const made = await awayRepo.findTrip(own, tx);
      if (made?.memberIds.includes(userId)) return made;
      throw current ? notOnThisTrip() : tripNotFound();
    }
    const plan = comeHome(current, today, { person: userId });
    if (plan.kind !== "leave") return endTripIn(scope, current, today);

    await awayRepo.setMembers(ref, plan.others, tx);
    scope.changed();
    if (!plan.ownDays) return null;
    await checkRoom(scope);
    const mine = { id: ownTripId, ...plan.ownDays, memberIds: [userId] };
    if (!(await insertTripWithMembers(scope, mine))) throw tripIdTaken();
    return mine;
  });
}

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

async function tripOn(scope: HouseholdScope, tripId: string, userId: string): Promise<Trip> {
  const trip = await tripOnIfAny(scope, tripId, userId);
  if (!trip) throw tripNotFound();
  return trip;
}

async function tripOnIfAny(
  scope: HouseholdScope,
  tripId: string,
  userId: string,
): Promise<Trip | null> {
  const trip = await awayRepo.findTrip({ householdId: scope.householdId, tripId }, scope.tx);
  if (trip && !trip.memberIds.includes(userId)) throw notOnThisTrip();
  return trip;
}

async function checkTrip(scope: HouseholdScope, trip: Trip): Promise<void> {
  const members = new Set(await householdsService.memberIdsOf(scope.householdId, scope.tx));
  if (!trip.memberIds.every((memberId) => members.has(memberId))) throw memberNotInHousehold();
  const others = await awayRepo.findTrips(scope.householdId, scope.tx);
  if (clashingTrip(trip, others)) throw overlaps();
}

async function checkRoom(scope: HouseholdScope): Promise<void> {
  if ((await awayRepo.countTrips(scope.householdId, scope.tx)) >= MAX_TRIPS) {
    throw tripLimitReached();
  }
}

async function insertTripWithMembers(scope: HouseholdScope, trip: Trip): Promise<boolean> {
  const { householdId, tx } = scope;
  const { id, firstDay, lastDay, memberIds } = trip;
  const inserted = await awayRepo.insertTrip({ id, householdId, firstDay, lastDay }, tx);
  if (inserted) await awayRepo.setMembers({ householdId, tripId: id }, memberIds, tx);
  return inserted;
}

export async function findAway(
  people: readonly { userId: string; day: Temporal.PlainDate }[],
): Promise<Set<string>> {
  const households = await householdsService.householdIdsOf(people.map(({ userId }) => userId));
  const trips = await awayRepo.findTripsOfAll([...new Set(households.values())], noTransaction);
  const away = people.filter(({ userId, day }) =>
    trips.get(households.get(userId) ?? "")?.some((trip) => isOnTripOn(trip, userId, day)),
  );
  return new Set(away.map(({ userId }) => userId));
}

export function findTripsEndedBefore(day: Temporal.PlainDate) {
  return awayRepo.findTripsEndedBefore(day, noTransaction);
}

export function deleteTrips(ids: readonly string[], tx: Transaction): Promise<void> {
  return awayRepo.deleteTrips(ids, tx);
}
