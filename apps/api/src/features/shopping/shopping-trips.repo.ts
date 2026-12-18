// Data access for shopping trips: someone out shopping for a list, who was told, and what's new on
// the list since they left. Split from shopping.repo.ts, which holds the lists, items and aisles.
import { and, asc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";

import { db, type Executor } from "../../db/db.ts";
import { user } from "../auth/auth.table.ts";
import { shoppingItem, shoppingList, shoppingTrip } from "./shopping.table.ts";

export type RunningTrip = {
  id: string;
  startedAt: Temporal.Instant;
  shopper: { id: string; name: string } | null;
};

/** The trip on the list that hasn't ended and started at or after `since`, if any */
export async function findRunningTrip(
  listId: string,
  since: Temporal.Instant,
  executor: Executor = db,
): Promise<RunningTrip | null> {
  const rows = await executor
    .select({
      id: shoppingTrip.id,
      startedAt: shoppingTrip.startedAt,
      shopperId: user.id,
      shopperName: user.name,
    })
    .from(shoppingTrip)
    .leftJoin(user, eq(user.id, shoppingTrip.shopperId))
    .where(
      and(
        eq(shoppingTrip.listId, listId),
        isNull(shoppingTrip.endedAt),
        gte(shoppingTrip.startedAt, since),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    startedAt: row.startedAt,
    shopper: row.shopperId !== null ? { id: row.shopperId, name: row.shopperName ?? "" } : null,
  };
}

export type EndedTrip = { id: string; shopperId: string; notified: boolean };

/** Ends the list's running trips, optionally only one person's or ones that started before a time. Returns the ones it ended. */
export async function endTrips(
  listId: string,
  at: Temporal.Instant,
  filter: { shopperId?: string; startedBefore?: Temporal.Instant } = {},
  executor: Executor = db,
): Promise<EndedTrip[]> {
  const rows = await executor
    .update(shoppingTrip)
    .set({ endedAt: at })
    .where(
      and(
        eq(shoppingTrip.listId, listId),
        isNull(shoppingTrip.endedAt),
        filter.shopperId !== undefined ? eq(shoppingTrip.shopperId, filter.shopperId) : undefined,
        filter.startedBefore !== undefined
          ? lt(shoppingTrip.startedAt, filter.startedBefore)
          : undefined,
      ),
    )
    .returning({
      id: shoppingTrip.id,
      shopperId: shoppingTrip.shopperId,
      notified: shoppingTrip.notified,
    });
  return rows;
}

export type TripWithNews = {
  id: string;
  householdId: string;
  listId: string;
  listName: string;
  shopperId: string;
  toldShopperUntil: Temporal.Instant | null;
};

/**
 * Trips still running (started at or after `since`) with something the shopper hasn't been told
 * about: an item still to get that someone else added after the trip started and after the last
 * telling, at or before `settledBefore`
 */
export async function findTripsWithNews(
  since: Temporal.Instant,
  settledBefore: Temporal.Instant,
  executor: Executor = db,
): Promise<TripWithNews[]> {
  return executor
    .select({
      id: shoppingTrip.id,
      householdId: shoppingTrip.householdId,
      listId: shoppingTrip.listId,
      listName: shoppingList.name,
      shopperId: shoppingTrip.shopperId,
      toldShopperUntil: shoppingTrip.toldShopperUntil,
    })
    .from(shoppingTrip)
    .innerJoin(shoppingList, eq(shoppingList.id, shoppingTrip.listId))
    .where(
      and(
        isNull(shoppingTrip.endedAt),
        gte(shoppingTrip.startedAt, since),
        sql`exists (
          select 1 from ${shoppingItem}
          where ${shoppingItem.listId} = ${shoppingTrip.listId}
            and ${shoppingItem.checkedAt} is null
            and ${shoppingItem.addedById} is distinct from ${shoppingTrip.shopperId}
            and ${shoppingItem.createdAt} > coalesce(${shoppingTrip.toldShopperUntil}, ${shoppingTrip.startedAt})
            and ${shoppingItem.createdAt} <= ${settledBefore.toString()}::timestamptz at time zone 'UTC'
        )`,
      ),
    );
}

/**
 * What the shopper's phone marks New, up to `settledBefore`: items still to get that someone other
 * than the shopper added after the trip started, oldest first, with who added them
 */
export async function findNewSinceTrip(
  trip: { id: string; listId: string; shopperId: string },
  settledBefore: Temporal.Instant,
  executor: Executor = db,
): Promise<{ name: string; addedBy: string | null }[]> {
  return executor
    .select({ name: shoppingItem.name, addedBy: user.name })
    .from(shoppingItem)
    .innerJoin(shoppingTrip, eq(shoppingTrip.id, trip.id))
    .leftJoin(user, eq(user.id, shoppingItem.addedById))
    .where(
      and(
        eq(shoppingItem.listId, trip.listId),
        isNull(shoppingItem.checkedAt),
        sql`${shoppingItem.addedById} is distinct from ${trip.shopperId}`,
        sql`${shoppingItem.createdAt} > ${shoppingTrip.startedAt}`,
        lte(shoppingItem.createdAt, settledBefore),
      ),
    )
    .orderBy(asc(shoppingItem.createdAt), asc(shoppingItem.id));
}

/**
 * Moves the trip's told mark from `from` to `until`, if it's still running and nobody moved the
 * mark first. Returns whether this call did, so two API instances never tell the same news twice.
 */
export async function claimTripNews(
  tripId: string,
  from: Temporal.Instant | null,
  until: Temporal.Instant,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingTrip)
    .set({ toldShopperUntil: until })
    .where(
      and(
        eq(shoppingTrip.id, tripId),
        isNull(shoppingTrip.endedAt),
        from === null
          ? isNull(shoppingTrip.toldShopperUntil)
          : eq(shoppingTrip.toldShopperUntil, from),
      ),
    )
    .returning({ id: shoppingTrip.id });
  return rows.length > 0;
}

/** Returns true when the trip was inserted, false when its id was already taken */
export async function insertTrip(
  values: Pick<
    typeof shoppingTrip.$inferInsert,
    "id" | "householdId" | "listId" | "shopperId" | "notified"
  >,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingTrip)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: shoppingTrip.id });
  return rows.length > 0;
}

export async function findTripById(
  id: string,
  executor: Executor = db,
): Promise<(RunningTrip & { listId: string; householdId: string }) | null> {
  const rows = await executor
    .select({
      id: shoppingTrip.id,
      listId: shoppingTrip.listId,
      householdId: shoppingTrip.householdId,
      startedAt: shoppingTrip.startedAt,
      shopperId: user.id,
      shopperName: user.name,
    })
    .from(shoppingTrip)
    .leftJoin(user, eq(user.id, shoppingTrip.shopperId))
    .where(eq(shoppingTrip.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    listId: row.listId,
    householdId: row.householdId,
    startedAt: row.startedAt,
    shopper: row.shopperId !== null ? { id: row.shopperId, name: row.shopperName ?? "" } : null,
  };
}

/** Whether a trip on the list that started at or after `since` sent notifications */
export async function wasNotifiedSince(
  listId: string,
  since: Temporal.Instant,
  executor: Executor = db,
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
