// Data access for House info: the only place that queries the house_info_entry table. Every query
// is scoped to a household, so an entry id from another household reads as missing.
import { and, asc, count, eq } from "drizzle-orm";

import { db, type Executor } from "../../db/db.ts";
import { houseInfoEntry } from "./house-info.table.ts";

export type EntryRecord = {
  id: string;
  kind: string;
  fields: unknown;
  sensitive: boolean;
  updatedBy: string | null;
  updatedAt: Temporal.Instant;
  createdAt: Temporal.Instant;
};

type EntryRef = { householdId: string; entryId: string };

export type EntryValues = {
  kind: string;
  fields: unknown;
  sensitive: boolean;
  updatedBy: string;
};

const columns = {
  id: houseInfoEntry.id,
  kind: houseInfoEntry.kind,
  fields: houseInfoEntry.fields,
  sensitive: houseInfoEntry.sensitive,
  updatedBy: houseInfoEntry.updatedBy,
  updatedAt: houseInfoEntry.updatedAt,
  createdAt: houseInfoEntry.createdAt,
};

const inHousehold = (ref: EntryRef) =>
  and(eq(houseInfoEntry.id, ref.entryId), eq(houseInfoEntry.householdId, ref.householdId));

export function findEntries(householdId: string, executor: Executor = db): Promise<EntryRecord[]> {
  return executor
    .select(columns)
    .from(houseInfoEntry)
    .where(eq(houseInfoEntry.householdId, householdId))
    .orderBy(asc(houseInfoEntry.createdAt), asc(houseInfoEntry.id));
}

export async function findEntry(
  ref: EntryRef,
  executor: Executor = db,
): Promise<EntryRecord | null> {
  const rows = await executor.select(columns).from(houseInfoEntry).where(inHousehold(ref)).limit(1);
  return rows[0] ?? null;
}

/** Returns false when an entry with that id already exists, e.g. a retried request */
export async function insertEntry(
  values: EntryValues & { id: string; householdId: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(houseInfoEntry)
    .values(values)
    .onConflictDoNothing({ target: houseInfoEntry.id })
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

/** Returns false when the household has no entry with that id */
export async function updateEntry(
  ref: EntryRef,
  values: EntryValues,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(houseInfoEntry)
    .set(values)
    .where(inHousehold(ref))
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

/** Returns false when the household had no entry with that id */
export async function deleteEntry(ref: EntryRef, executor: Executor = db): Promise<boolean> {
  const rows = await executor
    .delete(houseInfoEntry)
    .where(inHousehold(ref))
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

export async function countEntries(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(houseInfoEntry)
    .where(eq(houseInfoEntry.householdId, householdId));
  return rows[0]?.total ?? 0;
}
