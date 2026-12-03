// Data access for House info: the only place that queries the house_info_entry table. Every query
// is scoped to a household, so an entry id from another household reads as missing. An entry's
// fields are sealed on the way in and opened on the way out, so the rest of the app sees plain
// fields and the database only sealed ones.
import { and, asc, count, eq } from "drizzle-orm";

import { db, type Executor } from "../../db/db.ts";
import { houseInfoEntry } from "./house-info.table.ts";
import { openFields, sealFields, type EntryRef } from "./sealed-fields.ts";

export type EntryRecord = {
  id: string;
  kind: string;
  fields: unknown;
  sensitive: boolean;
  updatedBy: string | null;
  updatedAt: Temporal.Instant;
  createdAt: Temporal.Instant;
};

export type EntryValues = {
  kind: string;
  fields: unknown;
  sensitive: boolean;
  updatedBy: string;
};

type NewEntry = EntryValues & { id: string; householdId: string };

const columns = {
  id: houseInfoEntry.id,
  kind: houseInfoEntry.kind,
  sealedFields: houseInfoEntry.sealedFields,
  sensitive: houseInfoEntry.sensitive,
  updatedBy: houseInfoEntry.updatedBy,
  updatedAt: houseInfoEntry.updatedAt,
  createdAt: houseInfoEntry.createdAt,
};

const inHousehold = (ref: EntryRef) =>
  and(eq(houseInfoEntry.id, ref.entryId), eq(houseInfoEntry.householdId, ref.householdId));

function opened(
  householdId: string,
  { sealedFields, ...row }: Omit<EntryRecord, "fields"> & { sealedFields: string },
): EntryRecord {
  return { ...row, fields: openFields({ householdId, entryId: row.id }, sealedFields) };
}

function entryRow({ fields, ...values }: NewEntry) {
  const ref = { householdId: values.householdId, entryId: values.id };
  return { ...values, sealedFields: sealFields(ref, fields) };
}

export async function findEntries(
  householdId: string,
  executor: Executor = db,
): Promise<EntryRecord[]> {
  const rows = await executor
    .select(columns)
    .from(houseInfoEntry)
    .where(eq(houseInfoEntry.householdId, householdId))
    .orderBy(asc(houseInfoEntry.createdAt), asc(houseInfoEntry.id));
  return rows.map((row) => opened(householdId, row));
}

export async function findEntry(
  ref: EntryRef,
  executor: Executor = db,
): Promise<EntryRecord | null> {
  const rows = await executor.select(columns).from(houseInfoEntry).where(inHousehold(ref)).limit(1);
  return rows[0] ? opened(ref.householdId, rows[0]) : null;
}

/** Returns false when an entry with that id already exists, e.g. a retried request */
export async function insertEntry(values: NewEntry, executor: Executor = db): Promise<boolean> {
  const rows = await executor
    .insert(houseInfoEntry)
    .values(entryRow(values))
    .onConflictDoNothing({ target: houseInfoEntry.id })
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

/** Returns false when the household has no entry with that id */
export async function updateEntry(
  ref: EntryRef,
  { fields, ...values }: EntryValues,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(houseInfoEntry)
    .set({ ...values, sealedFields: sealFields(ref, fields) })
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
