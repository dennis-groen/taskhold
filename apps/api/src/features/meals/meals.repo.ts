import { and, asc, count, eq, gte, lt, lte, sql } from "drizzle-orm";

import { now } from "../../db/columns.ts";
import { db, type Executor, type Transaction } from "../../db/db.ts";
import { user } from "../auth/auth.table.ts";
import { householdMember } from "../households/households.table.ts";
import type { Cook } from "./meals.schema.ts";
import { meal, plannedMeal } from "./meals.table.ts";

export type MealRecord = {
  id: string;
  name: string;
  ingredients: string[];
  note: string | null;
  forgottenAt: Temporal.Instant | null;
};

export type PlannedMealRecord = {
  id: string;
  mealId: string;
  day: Temporal.PlainDate;
  cook: Cook | null;
};

type MealRef = { householdId: string; mealId: string };
type PlannedMealRef = { householdId: string; plannedMealId: string };

const mealFields = {
  id: meal.id,
  name: meal.name,
  ingredients: meal.ingredients,
  note: meal.note,
  forgottenAt: meal.forgottenAt,
};

const ownedMeal = (ref: MealRef) =>
  and(eq(meal.id, ref.mealId), eq(meal.householdId, ref.householdId));
const ownedPlannedMeal = (ref: PlannedMealRef) =>
  and(eq(plannedMeal.id, ref.plannedMealId), eq(plannedMeal.householdId, ref.householdId));

export function findMeals(householdId: string, executor: Executor = db): Promise<MealRecord[]> {
  return executor
    .select(mealFields)
    .from(meal)
    .where(eq(meal.householdId, householdId))
    .orderBy(asc(meal.nameKey));
}

export async function findMeal(ref: MealRef, executor: Executor = db): Promise<MealRecord | null> {
  const rows = await executor.select(mealFields).from(meal).where(ownedMeal(ref)).limit(1);
  return rows[0] ?? null;
}

export async function findMealByKey(
  householdId: string,
  nameKey: string,
  executor: Executor = db,
): Promise<MealRecord | null> {
  const rows = await executor
    .select(mealFields)
    .from(meal)
    .where(and(eq(meal.householdId, householdId), eq(meal.nameKey, nameKey)))
    .limit(1);
  return rows[0] ?? null;
}

export async function countMeals(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(meal)
    .where(eq(meal.householdId, householdId));
  return rows[0]?.total ?? 0;
}

export async function insertMeal(
  values: { id: string; householdId: string; name: string; nameKey: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(meal)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: meal.id });
  return rows.length > 0;
}

export async function updateMeal(
  ref: MealRef,
  changes: Partial<
    Pick<typeof meal.$inferInsert, "name" | "nameKey" | "ingredients" | "note" | "forgottenAt">
  >,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(meal)
    .set(changes)
    .where(ownedMeal(ref))
    .returning({ id: meal.id });
  return rows.length > 0;
}

function selectPlannedMeals(executor: Executor) {
  return executor
    .select({
      id: plannedMeal.id,
      mealId: plannedMeal.mealId,
      day: plannedMeal.day,
      cookId: householdMember.userId,
      cookName: user.name,
      cookImage: user.image,
    })
    .from(plannedMeal)
    .leftJoin(
      householdMember,
      and(
        eq(householdMember.userId, plannedMeal.cookId),
        eq(householdMember.householdId, plannedMeal.householdId),
        lte(householdMember.joinedAt, plannedMeal.cookSetAt),
      ),
    )
    .leftJoin(user, eq(user.id, householdMember.userId));
}

type PlannedMealRow = Awaited<ReturnType<ReturnType<typeof selectPlannedMeals>["where"]>>[number];

function toPlannedMealRecord(row: PlannedMealRow): PlannedMealRecord {
  return {
    id: row.id,
    mealId: row.mealId,
    day: row.day,
    cook:
      row.cookId && row.cookName
        ? { id: row.cookId, name: row.cookName, image: row.cookImage }
        : null,
  };
}

export async function findPlannedMeals(
  householdId: string,
  from: Temporal.PlainDate,
  executor: Executor = db,
): Promise<PlannedMealRecord[]> {
  const rows = await selectPlannedMeals(executor)
    .where(and(eq(plannedMeal.householdId, householdId), gte(plannedMeal.day, from)))
    .orderBy(asc(plannedMeal.day));
  return rows.map(toPlannedMealRecord);
}

export async function findPlannedMeal(
  ref: PlannedMealRef,
  executor: Executor = db,
): Promise<PlannedMealRecord | null> {
  const rows = await selectPlannedMeals(executor).where(ownedPlannedMeal(ref)).limit(1);
  return rows[0] ? toPlannedMealRecord(rows[0]) : null;
}

export type StoredPlannedMeal = {
  id: string;
  mealId: string;
  day: Temporal.PlainDate;
  cookId: string | null;
  cookSetAt: Temporal.Instant | null;
};

const storedFields = {
  id: plannedMeal.id,
  mealId: plannedMeal.mealId,
  day: plannedMeal.day,
  cookId: plannedMeal.cookId,
  cookSetAt: plannedMeal.cookSetAt,
};

export async function findPlannedOn(
  householdId: string,
  day: Temporal.PlainDate,
  executor: Executor = db,
): Promise<StoredPlannedMeal | null> {
  const rows = await executor
    .select(storedFields)
    .from(plannedMeal)
    .where(and(eq(plannedMeal.householdId, householdId), eq(plannedMeal.day, day)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findStoredPlannedMeal(
  ref: PlannedMealRef,
  executor: Executor = db,
): Promise<StoredPlannedMeal | null> {
  const rows = await executor
    .select(storedFields)
    .from(plannedMeal)
    .where(ownedPlannedMeal(ref))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertPlannedMeal(
  {
    cookSetAt,
    ...values
  }: Omit<StoredPlannedMeal, "cookSetAt"> & {
    householdId: string;
    cookSetAt?: Temporal.Instant | null;
  },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(plannedMeal)
    .values({
      ...values,
      cookSetAt: cookSetAt !== undefined ? cookSetAt : values.cookId ? now : null,
    })
    .onConflictDoNothing({ target: plannedMeal.id })
    .returning({ id: plannedMeal.id });
  return rows.length > 0;
}

export async function updatePlannedMeal(
  ref: PlannedMealRef,
  changes: Partial<Pick<typeof plannedMeal.$inferInsert, "day" | "cookId">>,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(plannedMeal)
    .set({
      ...changes,
      ...(changes.cookId !== undefined && { cookSetAt: changes.cookId ? now : null }),
    })
    .where(ownedPlannedMeal(ref))
    .returning({ id: plannedMeal.id });
  return rows.length > 0;
}

export async function deletePlannedMeal(
  ref: PlannedMealRef,
  executor: Executor = db,
): Promise<StoredPlannedMeal | null> {
  const rows = await executor
    .delete(plannedMeal)
    .where(ownedPlannedMeal(ref))
    .returning(storedFields);
  return rows[0] ?? null;
}

export async function deletePlannedMealsBefore(
  householdId: string,
  day: Temporal.PlainDate,
  executor: Executor = db,
): Promise<void> {
  await executor
    .delete(plannedMeal)
    .where(and(eq(plannedMeal.householdId, householdId), lt(plannedMeal.day, day)));
}

export async function holdMeals(householdId: string, tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`meals:${householdId}`}, 0))`,
  );
}
