import { and, asc, count, eq } from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { takeTurns } from "../../db/take-turns.ts";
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

export async function insertEntry(values: NewEntry, executor: Executor = db): Promise<boolean> {
  const rows = await executor
    .insert(houseInfoEntry)
    .values(entryRow(values))
    .onConflictDoNothing({ target: houseInfoEntry.id })
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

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

export async function deleteEntry(ref: EntryRef, executor: Executor = db): Promise<boolean> {
  const rows = await executor
    .delete(houseInfoEntry)
    .where(inHousehold(ref))
    .returning({ id: houseInfoEntry.id });
  return rows.length > 0;
}

export async function holdEntries(householdId: string, tx: Transaction): Promise<void> {
  await takeTurns(`house-info:${householdId}`, tx);
}

export async function countEntries(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(houseInfoEntry)
    .where(eq(houseInfoEntry.householdId, householdId));
  return rows[0]?.total ?? 0;
}
