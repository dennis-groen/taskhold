// Data access for time away: the only place that queries the away tables. Every query is scoped to
// a household, so another household's trip reads as missing.
import { and, asc, count, eq, inArray, lt, notExists, sql } from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { householdMember } from "../households/households.table.ts";
import type { Trip } from "./away.schema.ts";
import { awayMember, awayTrip } from "./away.table.ts";

type TripRef = { householdId: string; tripId: string };

const ofHousehold = (ref: TripRef) =>
  and(eq(awayTrip.id, ref.tripId), eq(awayTrip.householdId, ref.householdId));

/**
 * The household's trips, soonest first, with who's on them. A trip whose members have all left
 * has nobody to hold chores for, so it isn't one.
 */
export async function findTrips(householdId: string, executor: Executor = db): Promise<Trip[]> {
  return (await findTripsOfAll([householdId], executor)).get(householdId) ?? [];
}

/** Each household's trips as findTrips gives them, by household id; one without trips is left out */
export async function findTripsOfAll(
  householdIds: readonly string[],
  executor: Executor = db,
): Promise<Map<string, Trip[]>> {
  if (householdIds.length === 0) return new Map();
  const rows = await executor
    .select({
      id: awayTrip.id,
      householdId: awayTrip.householdId,
      firstDay: awayTrip.firstDay,
      lastDay: awayTrip.lastDay,
      userId: householdMember.userId,
    })
    .from(awayTrip)
    .innerJoin(awayMember, eq(awayMember.tripId, awayTrip.id))
    .innerJoin(householdMember, eq(householdMember.id, awayMember.memberId))
    .where(inArray(awayTrip.householdId, [...householdIds]))
    .orderBy(
      asc(awayTrip.firstDay),
      asc(awayTrip.createdAt),
      asc(awayTrip.id),
      asc(householdMember.userId),
    );
  const trips = new Map<string, Trip>();
  const byHousehold = new Map<string, Trip[]>();
  for (const { userId, householdId, ...days } of rows) {
    const found = trips.get(days.id);
    if (found) {
      found.memberIds.push(userId);
      continue;
    }
    const trip = { ...days, memberIds: [userId] };
    trips.set(trip.id, trip);
    byHousehold.set(householdId, [...(byHousehold.get(householdId) ?? []), trip]);
  }
  return byHousehold;
}

export async function findTrip(ref: TripRef, executor: Executor = db): Promise<Trip | null> {
  const trips = await findTrips(ref.householdId, executor);
  return trips.find((trip) => trip.id === ref.tripId) ?? null;
}

export async function countTrips(householdId: string, executor: Executor = db): Promise<number> {
  const [row] = await executor
    .select({ total: count() })
    .from(awayTrip)
    .where(eq(awayTrip.householdId, householdId));
  return row?.total ?? 0;
}

/**
 * Makes the household's writes to time away take turns until the transaction ends: each checks
 * the other trips before it writes
 */
export async function holdTrips(householdId: string, tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`away:${householdId}`}, 0))`,
  );
}

/** Inserts the trip unless its id is taken. True when this call inserted it. */
export async function insertTrip(
  values: {
    id: string;
    householdId: string;
    firstDay: Temporal.PlainDate;
    lastDay: Temporal.PlainDate;
  },
  executor: Executor = db,
): Promise<boolean> {
  const inserted = await executor
    .insert(awayTrip)
    .values(values)
    .onConflictDoNothing({ target: awayTrip.id })
    .returning({ id: awayTrip.id });
  return inserted.length > 0;
}

export async function updateTrip(
  ref: TripRef,
  days: { firstDay?: Temporal.PlainDate; lastDay?: Temporal.PlainDate },
  executor: Executor = db,
): Promise<void> {
  await executor.update(awayTrip).set(days).where(ofHousehold(ref));
}

/** True when there was a trip to delete */
export async function deleteTrip(ref: TripRef, executor: Executor = db): Promise<boolean> {
  const deleted = await executor
    .delete(awayTrip)
    .where(ofHousehold(ref))
    .returning({ id: awayTrip.id });
  return deleted.length > 0;
}

/** Puts exactly these members on the trip; the user ids must be the household's */
export async function setMembers(
  ref: TripRef,
  userIds: readonly string[],
  executor: Executor = db,
): Promise<void> {
  await executor.delete(awayMember).where(eq(awayMember.tripId, ref.tripId));
  const members = await executor
    .select({ id: householdMember.id })
    .from(householdMember)
    .where(
      and(
        eq(householdMember.householdId, ref.householdId),
        inArray(householdMember.userId, [...userIds]),
      ),
    );
  if (members.length === 0) return;
  await executor
    .insert(awayMember)
    .values(members.map((member) => ({ tripId: ref.tripId, memberId: member.id })));
}

/**
 * The trips, in any household, whose last day is before `day`, soonest first, for writing the
 * dates they held into the chores. Trips nobody is on any more come too, to be deleted.
 */
export function findTripsEndedBefore(
  day: Temporal.PlainDate,
  executor: Executor = db,
): Promise<{ id: string; householdId: string }[]> {
  return executor
    .select({ id: awayTrip.id, householdId: awayTrip.householdId })
    .from(awayTrip)
    .where(
      sql`${lt(awayTrip.lastDay, day)} or ${notExists(
        executor
          .select({ one: sql`1` })
          .from(awayMember)
          .where(eq(awayMember.tripId, awayTrip.id)),
      )}`,
    )
    .orderBy(asc(awayTrip.householdId), asc(awayTrip.lastDay));
}

export async function deleteTrips(ids: readonly string[], executor: Executor = db): Promise<void> {
  if (ids.length === 0) return;
  await executor.delete(awayTrip).where(inArray(awayTrip.id, [...ids]));
}
