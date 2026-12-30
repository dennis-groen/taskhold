import { and, count, eq, inArray, isNull, lt, sql } from "drizzle-orm";

import { now } from "../../db/columns.ts";
import { db, type Executor, type Transaction } from "../../db/db.ts";
import { user } from "../auth/auth.table.ts";
import { chore, choreCompletion } from "../chores/chores.table.ts";
import { anchorOf, repeatValues } from "../chores/repeat-columns.ts";
import { sealFields } from "../house-info/sealed-fields.ts";
import { houseInfoEntry } from "../house-info/house-info.table.ts";
import { household, householdMember } from "../households/households.table.ts";
import {
  shoppingItem,
  shoppingList,
  shoppingPurchase,
  shoppingTrip,
  shoppingTripStay,
} from "../shopping/shopping.table.ts";
import { meal, plannedMeal } from "../meals/meals.table.ts";
import { todo } from "../todos/todos.table.ts";
import type { DemoSeed } from "./demo-seed.ts";

export async function insertHousemates(names: string[], tx: Transaction): Promise<string[]> {
  const rows = names.map((name) => {
    const id = crypto.randomUUID();
    return { id, name, email: `housemate-${id}@demo.invalid`, isAnonymous: true };
  });
  await tx.insert(user).values(rows);
  return rows.map((row) => row.id);
}

export async function insertSeed(
  target: { householdId: string; visitorId: string; memberIds: string[] },
  seed: DemoSeed,
  tx: Transaction,
): Promise<void> {
  const { householdId, visitorId, memberIds } = target;
  await tx.insert(shoppingList).values(seed.lists.map((list) => ({ ...list, householdId })));
  await tx.insert(shoppingItem).values(seed.items);
  await tx
    .insert(shoppingPurchase)
    .values(seed.purchases.map((bought) => ({ id: crypto.randomUUID(), householdId, ...bought })));
  const tripId = crypto.randomUUID();
  await tx.insert(shoppingTrip).values({ id: tripId, householdId, notified: true, ...seed.trip });
  for (const [index, userId] of memberIds.toReversed().entries()) {
    await tx
      .update(householdMember)
      .set({
        joinedAt: sql`${householdMember.joinedAt} - interval '1 day' - interval '1 minute' * ${index}::int`,
      })
      .where(and(eq(householdMember.householdId, householdId), eq(householdMember.userId, userId)));
  }
  await tx.insert(shoppingTripStay).values({
    id: tripId,
    tripId,
    userId: seed.trip.shopperId,
    joinedAt: seed.trip.startedAt,
  });

  await tx.insert(chore).values(
    seed.chores.map(({ history: _history, repeat, ...rest }) => ({
      ...rest,
      householdId,
      ...repeatValues(repeat, anchorOf(repeat)),
    })),
  );
  const completions = seed.chores.flatMap(({ id, history }) =>
    history.map((entry) => ({ choreId: id, ...entry })),
  );
  if (completions.length > 0) await tx.insert(choreCompletion).values(completions);

  await tx.insert(todo).values(
    seed.todos.map(({ repeat = null, ...entry }) => ({
      ...entry,
      userId: visitorId,
      ...repeatValues(repeat, anchorOf(repeat)),
    })),
  );
  await tx.insert(houseInfoEntry).values(
    seed.houseInfo.map(({ fields, ...entry }) => {
      const id = crypto.randomUUID();
      return {
        ...entry,
        id,
        householdId,
        sealedFields: sealFields({ householdId, entryId: id }, fields),
      };
    }),
  );

  await tx.insert(meal).values(seed.meals.map((entry) => ({ ...entry, householdId })));
  await tx.insert(plannedMeal).values(
    seed.plannedMeals.map((entry) => ({
      ...entry,
      id: crypto.randomUUID(),
      householdId,
      cookSetAt: entry.cookId ? now : null,
    })),
  );
}

export async function countDemoHouseholds(executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(household)
    .where(eq(household.demo, true));
  return rows[0]?.total ?? 0;
}

export async function countDemoHouseholdsFrom(
  ip: string,
  executor: Executor = db,
): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(household)
    .where(and(eq(household.demo, true), eq(household.demoIp, ip)));
  return rows[0]?.total ?? 0;
}

export async function recordDemoIp(
  householdId: string,
  ip: string,
  tx: Transaction,
): Promise<void> {
  await tx.update(household).set({ demoIp: ip }).where(eq(household.id, householdId));
}

export async function lockDemoStarts(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('demo-start', 0))`);
}

export async function spendDemoWrite(
  userId: string,
  executor: Executor = db,
): Promise<number | null> {
  const rows = await executor
    .update(household)
    .set({ demoWrites: sql`${household.demoWrites} + 1` })
    .where(
      and(
        eq(household.demo, true),
        inArray(
          household.id,
          executor
            .select({ id: householdMember.householdId })
            .from(householdMember)
            .where(eq(householdMember.userId, userId)),
        ),
      ),
    )
    .returning({ writes: household.demoWrites });
  return rows[0]?.writes ?? null;
}

export type DemoHousehold = {
  id: string;
  createdAt: Temporal.Instant;
  memberIds: string[];
};

export async function findDemoHouseholdOf(
  userId: string,
  executor: Executor = db,
): Promise<DemoHousehold | null> {
  const rows = await executor
    .select({ id: household.id, createdAt: household.createdAt })
    .from(householdMember)
    .innerJoin(household, eq(household.id, householdMember.householdId))
    .where(and(eq(householdMember.userId, userId), eq(household.demo, true)))
    .limit(1);
  const found = rows[0];
  if (!found) return null;
  return { ...found, memberIds: await memberIdsOf([found.id], executor) };
}

export async function findDemoHouseholdsBefore(
  cutoff: Temporal.Instant,
  limit: number,
  executor: Executor = db,
): Promise<DemoHousehold[]> {
  const rows = await executor
    .select({ id: household.id, createdAt: household.createdAt })
    .from(household)
    .where(and(eq(household.demo, true), lt(household.createdAt, cutoff)))
    .orderBy(household.createdAt)
    .limit(limit);
  if (rows.length === 0) return [];
  const members = await executor
    .select({ householdId: householdMember.householdId, userId: householdMember.userId })
    .from(householdMember)
    .where(
      inArray(
        householdMember.householdId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => ({
    ...row,
    memberIds: members.filter((m) => m.householdId === row.id).map((m) => m.userId),
  }));
}

export async function findStrayAnonymousUsersBefore(
  cutoff: Temporal.Instant,
  limit: number,
  executor: Executor = db,
): Promise<string[]> {
  const rows = await executor
    .select({ id: user.id })
    .from(user)
    .leftJoin(householdMember, eq(householdMember.userId, user.id))
    .where(
      and(
        eq(user.isAnonymous, true),
        isNull(householdMember.id),
        sql`${user.createdAt} < ${cutoff.toString()}::timestamptz at time zone 'UTC'`,
      ),
    )
    .limit(limit);
  return rows.map((row) => row.id);
}

export async function deleteDemos(
  target: { householdIds: string[]; userIds: string[] },
  tx: Transaction,
): Promise<void> {
  if (target.householdIds.length > 0) {
    await tx
      .delete(household)
      .where(and(inArray(household.id, target.householdIds), eq(household.demo, true)));
  }
  if (target.userIds.length > 0) {
    await tx.delete(user).where(and(inArray(user.id, target.userIds), eq(user.isAnonymous, true)));
  }
}

async function memberIdsOf(householdIds: string[], executor: Executor): Promise<string[]> {
  const rows = await executor
    .select({ userId: householdMember.userId })
    .from(householdMember)
    .where(inArray(householdMember.householdId, householdIds));
  return rows.map((row) => row.userId);
}
