// Data access for shopping lists: with shopping-trips.repo.ts, the only place that queries shopping tables.
// Every list query is scoped to a household, so a list id from another household reads as missing.
import { and, asc, count, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type Executor } from "../../db/db.ts";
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
  Pick<typeof shoppingItem.$inferInsert, "name" | "quantity" | "checkedAt" | "checkedById">
>;

export async function findListsByHousehold(
  householdId: string,
  executor: Executor = db,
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

/** The household's lists, oldest first */
export function findLists(householdId: string, executor: Executor = db): Promise<ListRecord[]> {
  return executor
    .select(listFields)
    .from(shoppingList)
    .where(eq(shoppingList.householdId, householdId))
    .orderBy(asc(shoppingList.createdAt));
}

/** The household's lists among these ids, oldest first */
export function findListsById(
  ref: { householdId: string; listIds: readonly string[] },
  executor: Executor = db,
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
  executor: Executor = db,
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

/** Returns false when a list with that id already exists, e.g. a retried request */
export async function insertList(
  values: Pick<typeof shoppingList.$inferInsert, "id" | "householdId" | "name">,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingList)
    .values(values)
    .onConflictDoNothing({ target: shoppingList.id })
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

/** Returns false when the household has no list with that id */
export async function renameList(
  ref: { householdId: string; listId: string },
  name: string,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingList)
    .set({ name })
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

/** Sets how the list's aisles show (see shopping.table.ts). False when the household has no such list. */
export async function setListAisles(
  ref: { householdId: string; listId: string },
  aisles: { aisleOrder: string[] | null } | { sortByAisle: boolean | null },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(shoppingList)
    .set(aisles)
    .where(and(eq(shoppingList.id, ref.listId), eq(shoppingList.householdId, ref.householdId)))
    .returning({ id: shoppingList.id });
  return rows.length > 0;
}

/** Deletes the list and its items (ON DELETE CASCADE). Returns false when there was no such list. */
export async function deleteList(
  ref: { householdId: string; listId: string },
  executor: Executor = db,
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

/**
 * What selectItems reads, for a write to return. RETURNING can't join, so the names are subselects:
 * fine for one item, slower than the joins for a whole list.
 */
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

/** An item as the API sends it */
export function asShownItem(record: ItemRecord): ShoppingItem {
  return { ...record, checked: record.checkedAt !== null };
}

/** Newest first */
export async function findItems(listId: string, executor: Executor = db): Promise<ItemRecord[]> {
  return (await findItemsOfAll([listId], executor)).get(listId) ?? [];
}

/** The items of each of these lists, newest first, by list id; an empty list is left out */
export async function findItemsOfAll(
  listIds: readonly string[],
  executor: Executor = db,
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
  executor: Executor = db,
): Promise<ItemRecord | null> {
  const rows = await selectItems(executor)
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .limit(1);
  return rows[0] ? toItemRecord(rows[0]) : null;
}

/** Returns false when an item with that id already exists, e.g. a retried request */
export async function insertItem(
  values: {
    id?: typeof shoppingItem.$inferInsert.id;
    listId: typeof shoppingItem.$inferInsert.listId;
    name: typeof shoppingItem.$inferInsert.name;
    quantity: typeof shoppingItem.$inferInsert.quantity;
    addedById: typeof shoppingItem.$inferInsert.addedById;
  },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingItem)
    .values(values)
    .onConflictDoNothing({ target: shoppingItem.id })
    .returning({ id: shoppingItem.id });
  return rows.length > 0;
}

export type PurchaseHistoryRow = Omit<BoughtItem, "pairedWith">;

/** Returns the item after the change, or null when missing */
export async function updateItem(
  ref: { listId: string; itemId: string },
  changes: ItemChanges,
  executor: Executor = db,
): Promise<ItemRecord | null> {
  const rows = await executor
    .update(shoppingItem)
    .set(changes)
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .returning(writtenItem(executor));
  return rows[0] ? toItemRecord(rows[0]) : null;
}

/** Returns the photos the removed item had: none when the list has no item with that id */
export async function deleteItem(
  ref: { listId: string; itemId: string },
  executor: Executor = db,
): Promise<{ photoIds: (string | null)[] }> {
  const rows = await executor
    .delete(shoppingItem)
    .where(and(eq(shoppingItem.id, ref.itemId), eq(shoppingItem.listId, ref.listId)))
    .returning({ photoId: shoppingItem.photoId });
  return { photoIds: rows.map((row) => row.photoId) };
}

/** Returns how many items were removed, and the photos they had */
export async function deleteCheckedItems(
  listId: string,
  executor: Executor = db,
): Promise<{ removed: number; photoIds: (string | null)[] }> {
  const rows = await executor
    .delete(shoppingItem)
    .where(and(eq(shoppingItem.listId, listId), isNotNull(shoppingItem.checkedAt)))
    .returning({ photoId: shoppingItem.photoId });
  return { removed: rows.length, photoIds: rows.map((row) => row.photoId) };
}

/**
 * Inserts the item's purchase, or updates its name, quantity and list but not its time when the
 * household already has one. A row with the id from another household is left as it is. The
 * rules are in bought-items.ts, the only caller.
 */
export async function recordPurchase(
  ref: { householdId: string; listId: string; itemId: string },
  values: { name: string; quantity: string | null; boughtAt: Temporal.Instant },
  executor: Executor = db,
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

/** Deletes the household's purchase with the item's id (bought-items.ts) */
export async function forgetPurchase(
  ref: { householdId: string; itemId: string },
  executor: Executor = db,
): Promise<void> {
  await executor
    .delete(shoppingPurchase)
    .where(
      and(eq(shoppingPurchase.id, ref.itemId), eq(shoppingPurchase.householdId, ref.householdId)),
    );
}

/** Updates the name and quantity of the household's purchase with the item's id, if any (bought-items.ts) */
export async function updatePurchase(
  ref: { householdId: string; itemId: string },
  values: { name: string; quantity: string | null },
  executor: Executor = db,
): Promise<void> {
  await executor
    .update(shoppingPurchase)
    .set(values)
    .where(
      and(eq(shoppingPurchase.id, ref.itemId), eq(shoppingPurchase.householdId, ref.householdId)),
    );
}

/** Deletes the household's purchases whose `lower(name)` matches any of `names` (bought-items.ts) */
export async function forgetPurchasesByName(
  householdId: string,
  names: readonly string[],
  executor: Executor = db,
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

/**
 * Everything bought since `since`, one entry per name (ignoring case), spelled the way it was
 * last bought, with its usual quantity and the lists it was bought on. Two of the same on one day
 * count as one trip. Most trips first.
 */
export async function findPurchaseHistory(
  householdId: string,
  { since, limit }: { since: Temporal.Instant; limit: number },
  executor: Executor = db,
): Promise<PurchaseHistoryRow[]> {
  const key = sql`lower(${shoppingPurchase.name})`;
  const lastBoughtAt = sql`max(${shoppingPurchase.boughtAt})`.mapWith(shoppingPurchase.boughtAt);
  const trips = sql<number>`count(distinct ${shoppingPurchase.boughtAt}::date)`.mapWith(Number);
  const rows = await executor
    .select({
      name: sql<string>`(array_agg(${shoppingPurchase.name} order by ${shoppingPurchase.boughtAt} desc))[1]`,
      // Most common quantity across buys, counting no-quantity as '' so one occasional amount
      // doesn't override usually buying it without one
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

/** Distinct (lowercased item name, calendar day) pairs since `since`, for co-purchase detection */
export async function findPurchaseTripDays(
  householdId: string,
  { since }: { since: Temporal.Instant },
  executor: Executor = db,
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

export async function countLists(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(shoppingList)
    .where(eq(shoppingList.householdId, householdId));
  return rows[0]?.total ?? 0;
}

export async function countItems(listId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(shoppingItem)
    .where(eq(shoppingItem.listId, listId));
  return rows[0]?.total ?? 0;
}

/**
 * Locks the list row until the transaction ends, so people starting, joining and leaving a trip take
 * turns. Not "update", which would also hold up a tick: its purchase refers to the list, and a tick
 * holding an item that a clear waits for would then wait for the clear.
 */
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

/** Every item the household keeps in another aisle, by its matching name */
export async function findAisleChoices(
  householdId: string,
  executor: Executor = db,
): Promise<{ name: string; aisle: string }[]> {
  return executor
    .select({ name: shoppingAisleChoice.name, aisle: shoppingAisleChoice.aisle })
    .from(shoppingAisleChoice)
    .where(eq(shoppingAisleChoice.householdId, householdId))
    .orderBy(asc(shoppingAisleChoice.name));
}

/** Returns false when it was in that aisle already */
export async function saveAisleChoice(
  values: { householdId: string; name: string; aisle: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(shoppingAisleChoice)
    .values(values)
    .onConflictDoUpdate({
      target: [shoppingAisleChoice.householdId, shoppingAisleChoice.name],
      // The database's clock, as for a new row, so trimming compares like with like
      set: { aisle: values.aisle, updatedAt: sql`now()` },
      setWhere: sql`${shoppingAisleChoice.aisle} <> excluded.aisle`,
    })
    .returning({ name: shoppingAisleChoice.name });
  return rows.length > 0;
}

/** Returns false when there was no choice to remove */
export async function deleteAisleChoice(
  ref: { householdId: string; name: string },
  executor: Executor = db,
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

/** Keeps the household's `keep` most recent choices and deletes the rest */
export async function trimAisleChoices(
  householdId: string,
  keep: number,
  executor: Executor = db,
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
