import { and, asc, eq, exists, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";

import type { Executor } from "../../db/db.ts";
import { user } from "../auth/auth.table.ts";
import { householdMember } from "../households/households.table.ts";
import { shoppingItem, shoppingList, shoppingTrip, shoppingTripStay } from "./shopping.table.ts";

export type Shopper = { id: string; name: string; joinedAt: Temporal.Instant };

export type RunningTrip = {
  id: string;
  startedAt: Temporal.Instant;
  notified: boolean;
  clearedItemIds: string[];
  shoppers: Shopper[];
};

export async function findRunningTrip(
  listId: string,
  since: Temporal.Instant,
  executor: Executor,
): Promise<RunningTrip | null> {
  return (await findRunningTrips([listId], since, executor)).get(listId) ?? null;
}

export async function findRunningTrips(
  listIds: readonly string[],
  since: Temporal.Instant,
  executor: Executor,
): Promise<Map<string, RunningTrip>> {
  if (listIds.length === 0) return new Map();
  const rows = await executor
    .select({
      listId: shoppingTrip.listId,
      id: shoppingTrip.id,
      startedAt: shoppingTrip.startedAt,
      notified: shoppingTrip.notified,
      clearedItemIds: shoppingTrip.clearedItemIds,
      shopper: { id: user.id, name: user.name, joinedAt: shoppingTripStay.joinedAt },
    })
    .from(shoppingTrip)
    .innerJoin(
      shoppingTripStay,
      and(eq(shoppingTripStay.tripId, shoppingTrip.id), isNull(shoppingTripStay.leftAt)),
    )
    .innerJoin(
      householdMember,
      and(
        eq(householdMember.userId, shoppingTripStay.userId),
        eq(householdMember.householdId, shoppingTrip.householdId),
        lte(householdMember.joinedAt, shoppingTripStay.joinedAt),
      ),
    )
    .innerJoin(user, eq(user.id, shoppingTripStay.userId))
    .where(
      and(
        inArray(shoppingTrip.listId, [...listIds]),
        isNull(shoppingTrip.endedAt),
        gte(shoppingTrip.startedAt, since),
      ),
    )
    .orderBy(asc(shoppingTripStay.joinedAt), asc(shoppingTripStay.id));
  const trips = new Map<string, RunningTrip>();
  for (const { listId, shopper, ...trip } of rows) {
    const running = trips.get(listId);
    if (running) running.shoppers.push(shopper);
    else trips.set(listId, { ...trip, shoppers: [shopper] });
  }
  return trips;
}

export async function endTrip(
  listId: string,
  at: Temporal.Instant,
  executor: Executor,
): Promise<void> {
  await executor
    .update(shoppingTrip)
    .set({ endedAt: at })
    .where(and(eq(shoppingTrip.listId, listId), isNull(shoppingTrip.endedAt)));
}

export async function endStays(
  tripId: string,
  at: Temporal.Instant,
  { userId }: { userId?: string } = {},
  executor: Executor,
): Promise<void> {
  await executor
    .update(shoppingTripStay)
    .set({ leftAt: at })
    .where(
      and(
        eq(shoppingTripStay.tripId, tripId),
        isNull(shoppingTripStay.leftAt),
        userId !== undefined ? eq(shoppingTripStay.userId, userId) : undefined,
      ),
    );
}

export type Stay = {
  userId: string;
  name: string;
  joinedAt: Temporal.Instant;
  leftAt: Temporal.Instant | null;
};

export async function findStays(tripId: string, executor: Executor): Promise<Stay[]> {
  return executor
    .select({
      userId: shoppingTripStay.userId,
      name: user.name,
      joinedAt: shoppingTripStay.joinedAt,
      leftAt: shoppingTripStay.leftAt,
    })
    .from(shoppingTripStay)
    .innerJoin(user, eq(user.id, shoppingTripStay.userId))
    .where(eq(shoppingTripStay.tripId, tripId))
    .orderBy(asc(shoppingTripStay.joinedAt), asc(shoppingTripStay.id));
}

export async function setClearedItems(
  tripId: string,
  itemIds: readonly string[],
  executor: Executor,
): Promise<void> {
  await executor
    .update(shoppingTrip)
    .set({ clearedItemIds: [...itemIds] })
    .where(eq(shoppingTrip.id, tripId));
}

export type StayWithNews = {
  id: string;
  tripId: string;
  listId: string;
  listName: string;
  shopperId: string;
  toldUntil: Temporal.Instant | null;
};

export async function findStaysWithNews(
  since: Temporal.Instant,
  settledBefore: Temporal.Instant,
  executor: Executor,
): Promise<StayWithNews[]> {
  return executor
    .select({
      id: shoppingTripStay.id,
      tripId: shoppingTrip.id,
      listId: shoppingTrip.listId,
      listName: shoppingList.name,
      shopperId: shoppingTripStay.userId,
      toldUntil: shoppingTripStay.toldUntil,
    })
    .from(shoppingTripStay)
    .innerJoin(shoppingTrip, eq(shoppingTrip.id, shoppingTripStay.tripId))
    .innerJoin(shoppingList, eq(shoppingList.id, shoppingTrip.listId))
    .where(
      and(
        isNull(shoppingTripStay.leftAt),
        isNull(shoppingTrip.endedAt),
        gte(shoppingTrip.startedAt, since),
        sql`exists (
          select 1 from ${shoppingItem}
          where ${shoppingItem.listId} = ${shoppingTrip.listId}
            and ${shoppingItem.checkedAt} is null
            and ${shoppingItem.addedById} is distinct from ${shoppingTripStay.userId}
            and ${shoppingItem.createdAt} > coalesce(${shoppingTripStay.toldUntil}, ${shoppingTripStay.joinedAt})
            and ${shoppingItem.createdAt} <= ${settledBefore.toString()}::timestamptz at time zone 'UTC'
        )`,
      ),
    );
}

export async function findNewSinceJoining(
  stayIds: readonly string[],
  settledBefore: Temporal.Instant,
  executor: Executor,
): Promise<Map<string, { name: string; addedBy: string | null }[]>> {
  if (stayIds.length === 0) return new Map();
  const rows = await executor
    .select({ stayId: shoppingTripStay.id, name: shoppingItem.name, addedBy: user.name })
    .from(shoppingItem)
    .innerJoin(shoppingTrip, eq(shoppingTrip.listId, shoppingItem.listId))
    .innerJoin(shoppingTripStay, eq(shoppingTripStay.tripId, shoppingTrip.id))
    .leftJoin(user, eq(user.id, shoppingItem.addedById))
    .where(
      and(
        inArray(shoppingTripStay.id, [...stayIds]),
        isNull(shoppingItem.checkedAt),
        sql`${shoppingItem.addedById} is distinct from ${shoppingTripStay.userId}`,
        sql`${shoppingItem.createdAt} > ${shoppingTripStay.joinedAt}`,
        lte(shoppingItem.createdAt, settledBefore),
      ),
    )
    .orderBy(asc(shoppingItem.createdAt), asc(shoppingItem.id));
  return Map.groupBy(rows, ({ stayId }) => stayId);
}

export async function claimNews(
  stayId: string,
  from: Temporal.Instant | null,
  until: Temporal.Instant,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingTripStay)
    .set({ toldUntil: until })
    .where(
      and(
        eq(shoppingTripStay.id, stayId),
        isNull(shoppingTripStay.leftAt),
        from === null ? isNull(shoppingTripStay.toldUntil) : eq(shoppingTripStay.toldUntil, from),
        exists(
          executor
            .select({ id: shoppingTrip.id })
            .from(shoppingTrip)
            .innerJoin(householdMember, eq(householdMember.householdId, shoppingTrip.householdId))
            .where(
              and(
                eq(shoppingTrip.id, shoppingTripStay.tripId),
                isNull(shoppingTrip.endedAt),
                eq(householdMember.userId, shoppingTripStay.userId),
                lte(householdMember.joinedAt, shoppingTripStay.joinedAt),
              ),
            ),
        ),
      ),
    )
    .returning({ id: shoppingTripStay.id });
  return rows.length > 0;
}

export async function deleteTripsBefore(
  listId: string,
  before: Temporal.Instant,
  executor: Executor,
): Promise<void> {
  await executor
    .delete(shoppingTrip)
    .where(and(eq(shoppingTrip.listId, listId), lt(shoppingTrip.startedAt, before)));
}

export async function insertTrip(
  values: Pick<
    typeof shoppingTrip.$inferInsert,
    "id" | "householdId" | "listId" | "shopperId" | "notified"
  >,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingTrip)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: shoppingTrip.id });
  return rows.length > 0;
}

export async function insertStay(
  values: Pick<typeof shoppingTripStay.$inferInsert, "id" | "tripId" | "userId">,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingTripStay)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: shoppingTripStay.id });
  return rows.length > 0;
}

export async function findStayById(
  id: string,
  executor: Executor,
): Promise<{
  userId: string;
  tripId: string;
  listId: string;
  startedAt: Temporal.Instant;
} | null> {
  const rows = await executor
    .select({
      userId: shoppingTripStay.userId,
      tripId: shoppingTrip.id,
      listId: shoppingTrip.listId,
      startedAt: shoppingTrip.startedAt,
    })
    .from(shoppingTripStay)
    .innerJoin(shoppingTrip, eq(shoppingTrip.id, shoppingTripStay.tripId))
    .where(eq(shoppingTripStay.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function wasNotifiedSince(
  listId: string,
  since: Temporal.Instant,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .select({ id: shoppingTrip.id })
    .from(shoppingTrip)
    .where(
      and(
        eq(shoppingTrip.listId, listId),
        eq(shoppingTrip.notified, true),
        gte(shoppingTrip.startedAt, since),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
