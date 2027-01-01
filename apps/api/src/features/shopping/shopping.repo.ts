import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { now } from "../../db/columns.ts";
import type { Executor, Transaction } from "../../db/db.ts";
import { takeTurns } from "../../db/take-turns.ts";
import { user } from "../auth/auth.table.ts";
import {
  shoppingAisleChoice,
  shoppingItem,
  shoppingList,
  shoppingPurchase,
} from "./shopping.table.ts";
import type {
  BoughtItem,
  ShoppingItem,
  ShoppingItemRecord,
  ShoppingListSummary,
} from "./shopping.schema.ts";

export type ListSummaryRecord = ShoppingListSummary;
export type ItemRecord = ShoppingItemRecord;
export type ItemChanges = Partial<
  Pick<typeof shoppingItem.$inferInsert, "name" | "quantity" | "checkedById">
>;

export async function findListsByHousehold(
  householdId: string,
  executor: Executor,
): Promise<ListSummaryRecord[]> {
  return executor
    .select({
      id: shoppingList.id,
      name: shoppingList.name,
      itemCount: count(shoppingItem.id),
      openCount:
        sql<number>`count(${shoppingItem.id}) filter (where ${shoppingItem.checkedAt} is null)`.mapWith(
          Number,
        ),
    })
    .from(shoppingList)
    .leftJoin(shoppingItem, eq(shoppingItem.listId, shoppingList.id))
    .where(eq(shoppingList.householdId, householdId))
    .groupBy(shoppingList.id)
    .orderBy(asc(shoppingList.createdAt));
}

const listFields = {
  id: shoppingList.id,
  name: shoppingList.name,
  aisleOrder: shoppingList.aisleOrder,
  sortByAisle: shoppingList.sortByAisle,
};

export function findLists(householdId: string, executor: Executor): Promise<ListRecord[]> {
  return executor
    .select(listFields)
    .from(shoppingList)
    .where(eq(shoppingList.householdId, householdId))
    .orderBy(asc(shoppingList.createdAt));
}

export function findListsById(
  ref: { householdId: string; listIds: readonly string[] },
  executor: Executor,
): Promise<ListRecord[]> {
  return executor
    .select(listFields)
    .from(shoppingList)
    .where(
      and(
        inArray(shoppingList.id, [...ref.listIds]),
        eq(shoppingList.householdId, ref.householdId),
      ),
    )
    .orderBy(asc(shoppingList.createdAt));
}

export async function findList(
  ref: { householdId: string; listId: string },
  executor: Executor,
): Promise<ListRecord | null> {
  const rows = await executor
    .select(listFields)
    .from(shoppingList)
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .limit(1);
  return rows[0] ?? null;
}

export type ListRecord = {
  id: string;
  name: string;
  aisleOrder: string[] | null;
  sortByAisle: boolean | null;
};

export async function insertList(
  values: Pick<typeof shoppingList.$inferInsert, "id" | "householdId" | "name">,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingList)
    .values(values)
    .onConflictDoNothing({ target: shoppingList.id })
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

export async function renameList(
  ref: { householdId: string; listId: string },
  name: string,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingList)
    .set({ name })
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

export async function setListAisles(
  ref: { householdId: string; listId: string },
  aisles: { aisleOrder: string[] | null } | { sortByAisle: boolean | null },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingList)
    .set(aisles)
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

export async function deleteList(
  ref: { householdId: string; listId: string },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .delete(shoppingList)
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

const addedBy = alias(user, "added_by");
const checkedBy = alias(user, "checked_by");

const itemFields = {
  id: shoppingItem.id,
  listId: shoppingItem.listId,
  name: shoppingItem.name,
  quantity: shoppingItem.quantity,
  addedById: shoppingItem.addedById,
  checkedById: shoppingItem.checkedById,
  checkedAt: shoppingItem.checkedAt,
  createdAt: shoppingItem.createdAt,
  photoId: shoppingItem.photoId,
};

function selectItems(executor: Executor) {
  return executor
    .select({ ...itemFields, addedByName: addedBy.name, checkedByName: checkedBy.name })
    .from(shoppingItem)
    .leftJoin(addedBy, eq(addedBy.id, shoppingItem.addedById))
    .leftJoin(checkedBy, eq(checkedBy.id, shoppingItem.checkedById));
}

function writtenItem(executor: Executor) {
  const addedByName = executor
    .select({ name: addedBy.name })
    .from(addedBy)
    .where(eq(addedBy.id, shoppingItem.addedById));
  const checkedByName = executor
    .select({ name: checkedBy.name })
    .from(checkedBy)
    .where(eq(checkedBy.id, shoppingItem.checkedById));
  return {
    ...itemFields,
    addedByName: sql<string | null>`${addedByName}`,
    checkedByName: sql<string | null>`${checkedByName}`,
  };
}

type ItemRow = Awaited<ReturnType<ReturnType<typeof selectItems>["where"]>>[number];

function toItemRecord(row: ItemRow): ItemRecord {
  return {
    id: row.id,
    name: row.name,
    quantity: row.quantity,
    addedBy: row.addedById && row.addedByName ? { id: row.addedById, name: row.addedByName } : null,
    checkedBy:
      row.checkedById && row.checkedByName
        ? { id: row.checkedById, name: row.checkedByName }
        : null,
    checkedAt: row.checkedAt,
    createdAt: row.createdAt,
    photoId: row.photoId,
  };
}

export function asShownItem(record: ItemRecord): ShoppingItem {
  return { ...record, checked: record.checkedAt !== null };
}

export async function findItems(listId: string, executor: Executor): Promise<ItemRecord[]> {
  return (await findItemsOfAll([listId], executor)).get(listId) ?? [];
}

export async function findItemsOfAll(
  listIds: readonly string[],
  executor: Executor,
): Promise<Map<string, ItemRecord[]>> {
  if (listIds.length === 0) return new Map();
  const rows = await selectItems(executor)
    .where(inArray(shoppingItem.listId, [...listIds]))
    .orderBy(desc(shoppingItem.createdAt), desc(shoppingItem.id));
  const byList = Map.groupBy(rows, (row) => row.listId);
  return new Map([...byList].map(([listId, items]) => [listId, items.map(toItemRecord)]));
}

export async function findItem(
  ref: { listId: string; itemId: string },
  executor: Executor,
): Promise<ItemRecord | null> {
  const rows = await selectItems(executor)
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .limit(1);
  return rows[0] ? toItemRecord(rows[0]) : null;
}

export async function insertItem(
  values: {
    id?: typeof shoppingItem.$inferInsert.id;
    listId: typeof shoppingItem.$inferInsert.listId;
    name: typeof shoppingItem.$inferInsert.name;
    quantity: typeof shoppingItem.$inferInsert.quantity;
    addedById: typeof shoppingItem.$inferInsert.addedById;
  },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingItem)
    .values(values)
    .onConflictDoNothing({ target: shoppingItem.id })
    .returning({ id: shoppingItem.id });
  return rows.length > 0;
}

export type PurchaseHistoryRow = Omit<BoughtItem, "pairedWith">;

export async function updateItem(
  ref: { listId: string; itemId: string },
  changes: ItemChanges,
  executor: Executor,
): Promise<ItemRecord | null> {
  const rows = await executor
    .update(shoppingItem)
    .set({
      ...changes,
      ...(changes.checkedById !== undefined && { checkedAt: changes.checkedById ? now : null }),
    })
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .returning(writtenItem(executor));
  return rows[0] ? toItemRecord(rows[0]) : null;
}

export async function deleteItem(
  ref: { listId: string; itemId: string },
  executor: Executor,
): Promise<{ photoIds: (string | null)[] }> {
  const rows = await executor
    .delete(shoppingItem)
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .returning({ photoId: shoppingItem.photoId });
  return { photoIds: rows.map((row) => row.photoId) };
}

export async function deleteCheckedItems(
  listId: string,
  executor: Executor,
): Promise<{ removed: number; photoIds: (string | null)[] }> {
  const rows = await executor
    .delete(shoppingItem)
    .where(and(eq(shoppingItem.listId, listId), isNotNull(shoppingItem.checkedAt)))
    .returning({ photoId: shoppingItem.photoId });
  return { removed: rows.length, photoIds: rows.map((row) => row.photoId) };
}

export async function recordPurchase(
  ref: { householdId: string; listId: string; itemId: string },
  values: { name: string; quantity: string | null; boughtAt: Temporal.Instant },
  executor: Executor,
): Promise<void> {
  await executor
    .insert(shoppingPurchase)
    .values({ id: ref.itemId, householdId: ref.householdId, listId: ref.listId, ...values })
    .onConflictDoUpdate({
      target: shoppingPurchase.id,
      set: { listId: ref.listId, name: values.name, quantity: values.quantity },
      setWhere: eq(shoppingPurchase.householdId, ref.householdId),
    });
}

export async function deletePurchasesBefore(
  householdId: string,
  before: Temporal.Instant,
  executor: Executor,
): Promise<void> {
  await executor
    .delete(shoppingPurchase)
    .where(
      and(eq(shoppingPurchase.householdId, householdId), lt(shoppingPurchase.boughtAt, before)),
    );
}

export async function forgetPurchase(
  ref: { householdId: string; itemId: string },
  executor: Executor,
): Promise<void> {
  await executor
    .delete(shoppingPurchase)
    .where(
      and(eq(shoppingPurchase.id, ref.itemId), eq(shoppingPurchase.householdId, ref.householdId)),
    );
}

export async function updatePurchase(
  ref: { householdId: string; itemId: string },
  values: { name: string; quantity: string | null },
  executor: Executor,
): Promise<void> {
  await executor
    .update(shoppingPurchase)
    .set(values)
    .where(
      and(eq(shoppingPurchase.id, ref.itemId), eq(shoppingPurchase.householdId, ref.householdId)),
    );
}

export async function forgetPurchasesByName(
  householdId: string,
  names: readonly string[],
  executor: Executor,
): Promise<number> {
  const lowered = [...new Set(names.map((name) => name.toLowerCase()))];
  if (lowered.length === 0) return 0;
  const rows = await executor
    .delete(shoppingPurchase)
    .where(
      and(
        eq(shoppingPurchase.householdId, householdId),
        inArray(sql`lower(${shoppingPurchase.name})`, lowered),
      ),
    )
    .returning({ id: shoppingPurchase.id });
  return rows.length;
}

export async function findPurchaseHistory(
  householdId: string,
  { since, limit }: { since: Temporal.Instant; limit: number },
  executor: Executor,
): Promise<PurchaseHistoryRow[]> {
  const key = sql`lower(${shoppingPurchase.name})`;
  const lastBoughtAt = sql`max(${shoppingPurchase.boughtAt})`.mapWith(shoppingPurchase.boughtAt);
  const trips = sql<number>`count(distinct ${shoppingPurchase.boughtAt}::date)`.mapWith(Number);
  const rows = await executor
    .select({
      name: sql<string>`(array_agg(${shoppingPurchase.name} order by ${shoppingPurchase.boughtAt} desc))[1]`,
      quantity: sql<
        string | null
      >`nullif(mode() within group (order by coalesce(${shoppingPurchase.quantity}, '')), '')`,
      trips,
      firstBoughtAt: sql`min(${shoppingPurchase.boughtAt})`.mapWith(shoppingPurchase.boughtAt),
      lastBoughtAt,
      listIds: sql<
        string[]
      >`coalesce(array_agg(distinct ${shoppingPurchase.listId}) filter (where ${shoppingPurchase.listId} is not null), array[]::text[])`,
    })
    .from(shoppingPurchase)
    .where(
      and(eq(shoppingPurchase.householdId, householdId), gte(shoppingPurchase.boughtAt, since)),
    )
    .groupBy(key)
    .orderBy(desc(trips), desc(lastBoughtAt))
    .limit(limit);
  return rows;
}

export async function findPurchaseTripDays(
  householdId: string,
  { since }: { since: Temporal.Instant },
  executor: Executor,
): Promise<{ item: string; day: string }[]> {
  return executor
    .selectDistinct({
      item: sql<string>`lower(${shoppingPurchase.name})`,
      day: sql<string>`${shoppingPurchase.boughtAt}::date::text`,
    })
    .from(shoppingPurchase)
    .where(
      and(eq(shoppingPurchase.householdId, householdId), gte(shoppingPurchase.boughtAt, since)),
    );
}

export async function holdLists(householdId: string, tx: Transaction): Promise<void> {
  await takeTurns(`shopping-lists:${householdId}`, tx);
}

export async function countLists(householdId: string, executor: Executor): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(shoppingList)
    .where(eq(shoppingList.householdId, householdId));
  return rows[0]?.total ?? 0;
}

export async function holdItems(listId: string, tx: Transaction): Promise<void> {
  await takeTurns(`shopping-items:${listId}`, tx);
}

export async function countItems(listId: string, executor: Executor): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(shoppingItem)
    .where(eq(shoppingItem.listId, listId));
  return rows[0]?.total ?? 0;
}

export async function lockList(
  ref: { householdId: string; listId: string },
  executor: Executor,
): Promise<{ id: string; name: string } | null> {
  const rows = await executor
    .select({ id: shoppingList.id, name: shoppingList.name })
    .from(shoppingList)
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .limit(1)
    .for("no key update");
  return rows[0] ?? null;
}

export async function findAisleChoices(
  householdId: string,
  executor: Executor,
): Promise<{ name: string; aisle: string }[]> {
  return executor
    .select({ name: shoppingAisleChoice.name, aisle: shoppingAisleChoice.aisle })
    .from(shoppingAisleChoice)
    .where(eq(shoppingAisleChoice.householdId, householdId))
    .orderBy(asc(shoppingAisleChoice.name));
}

export async function saveAisleChoice(
  values: { householdId: string; name: string; aisle: string },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingAisleChoice)
    .values(values)
    .onConflictDoUpdate({
      target: [shoppingAisleChoice.householdId, shoppingAisleChoice.name],
      set: { aisle: values.aisle, updatedAt: sql`now()` },
      setWhere: sql`${shoppingAisleChoice.aisle} <> excluded.aisle`,
    })
    .returning({ name: shoppingAisleChoice.name });
  return rows.length > 0;
}

export async function deleteAisleChoice(
  ref: { householdId: string; name: string },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .delete(shoppingAisleChoice)
    .where(
      and(
        eq(shoppingAisleChoice.householdId, ref.householdId),
        eq(shoppingAisleChoice.name, ref.name),
      ),
    )
    .returning({ name: shoppingAisleChoice.name });
  return rows.length > 0;
}

export async function trimAisleChoices(
  householdId: string,
  keep: number,
  executor: Executor,
): Promise<void> {
  const kept = executor
    .select({ name: shoppingAisleChoice.name })
    .from(shoppingAisleChoice)
    .where(eq(shoppingAisleChoice.householdId, householdId))
    .orderBy(desc(shoppingAisleChoice.updatedAt), asc(shoppingAisleChoice.name))
    .limit(keep);
  await executor
    .delete(shoppingAisleChoice)
    .where(
      and(
        eq(shoppingAisleChoice.householdId, householdId),
        sql`${shoppingAisleChoice.name} not in (${kept})`,
      ),
    );
}
