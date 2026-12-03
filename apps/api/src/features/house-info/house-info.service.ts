// Business rules for House info: the practical facts a household needs to know. Every member can
// see and change every entry; nobody else can, and an entry from another household looks the same
// as one that doesn't exist.
//
// Entries hold codes and passwords, so the wide event only ever gets ids and kinds.
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import { entryLines } from "./entry-lines.ts";
import * as houseInfoRepo from "./house-info.repo.ts";
import { entryIdTaken, entryLimitReached, entryNotFound } from "./house-info.errors.ts";
import {
  entryContent,
  type CreateEntryInput,
  type Departure,
  type Entry,
  type EntryContent,
} from "./house-info.schema.ts";

// Far above what a household writes down; it keeps one account from filling the shared database
const MAX_ENTRIES = 100;

/** Every write to a household's House info goes through here (see householdWrites) */
const writeHouseInfo = householdsService.householdWrites("house-info");

export async function getHouseInfo(
  userId: string,
): Promise<{ entries: Entry[]; departure: Departure | null }> {
  const household = await householdsService.getMembershipOf(userId);
  const [records, departures] = await Promise.all([
    houseInfoRepo.findEntries(household.id),
    householdsService.findDeparturesSeenBy(userId, household.id),
  ]);
  annotate("house_info", { count: records.length, departures: departures.length });
  return { entries: records.map(toEntry), departure: toDeparture(departures) };
}

export function createEntry(userId: string, input: CreateEntryInput): Promise<Entry> {
  const id = input.id ?? crypto.randomUUID();
  annotate("house_info", { entry_id: id, kind: input.kind });
  return writeHouseInfo(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, entryId: id };
    // A retry of an add that already got in answers with that entry, whatever has changed since
    const existing = await houseInfoRepo.findEntry(ref, tx);
    if (existing) return toEntry(existing);

    if ((await houseInfoRepo.countEntries(householdId, tx)) >= MAX_ENTRIES) {
      throw entryLimitReached();
    }
    const inserted = await houseInfoRepo.insertEntry(
      { id, householdId, ...valuesOf(input, userId) },
      tx,
    );
    // Not inserted: an id that belongs to another household (or a retry that raced its twin)
    const record = await houseInfoRepo.findEntry(ref, tx);
    if (!record) throw entryIdTaken();
    if (inserted) scope.changed();
    return toEntry(record);
  });
}

/**
 * Replaces what the entry says with `content`, the kind included. Fields the edit didn't send stay,
 * so an app from before a field was added can't wipe it.
 */
export function updateEntry(
  userId: string,
  entryId: string,
  content: EntryContent,
): Promise<Entry> {
  annotate("house_info", { entry_id: entryId, kind: content.kind });
  return writeHouseInfo(userId, async (scope) => {
    const ref = { householdId: scope.householdId, entryId };
    const current = await houseInfoRepo.findEntry(ref, scope.tx);
    if (!current) throw entryNotFound();
    const values = valuesOf(content, userId);
    if (current.kind === content.kind && isRecord(current.fields)) {
      values.fields = { ...current.fields, ...content.fields };
    }
    if (!(await houseInfoRepo.updateEntry(ref, values, scope.tx))) throw entryNotFound();
    scope.changed();
    const record = await houseInfoRepo.findEntry(ref, scope.tx);
    if (!record) throw entryNotFound();
    return toEntry(record);
  });
}

/** Deleting an entry that's already gone succeeds, so a retried delete doesn't fail */
export async function deleteEntry(userId: string, entryId: string): Promise<void> {
  annotate("house_info", { entry_id: entryId });
  await writeHouseInfo(userId, async (scope) => {
    const ref = { householdId: scope.householdId, entryId };
    if (await houseInfoRepo.deleteEntry(ref, scope.tx)) scope.changed();
  });
}

/**
 * "Leave as is": the members have dealt with everyone who left up to `leftAt`, so House info stops
 * listing what they knew. Someone who left later still shows.
 */
export async function acknowledgeDeparture(
  userId: string,
  leftAt: Temporal.Instant,
): Promise<void> {
  await writeHouseInfo(userId, async (scope) => {
    await householdsService.forgetDepartures(scope.householdId, leftAt, scope.tx);
    scope.changed();
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function valuesOf(content: EntryContent, userId: string): houseInfoRepo.EntryValues {
  return {
    kind: content.kind,
    fields: content.fields,
    sensitive: content.sensitive,
    updatedBy: userId,
  };
}

function toEntry(record: houseInfoRepo.EntryRecord): Entry {
  // Only this API writes entries, from the same schemas, so a stored entry always parses
  const content = entryContent.parse({
    kind: record.kind,
    fields: record.fields,
    sensitive: record.sensitive,
  });
  return {
    id: record.id,
    ...content,
    ...entryLines(content),
    updatedBy: record.updatedBy,
    updatedAt: record.updatedAt,
    createdAt: record.createdAt,
  };
}

/** Everyone who left, latest first, as one departure as of the latest */
function toDeparture(departures: { name: string; leftAt: Temporal.Instant }[]): Departure | null {
  const [latest] = departures;
  if (!latest) return null;
  return { names: [...new Set(departures.map(({ name }) => name))], leftAt: latest.leftAt };
}
