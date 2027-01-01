import { noTransaction } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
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

const MAX_ENTRIES = 100;

const writeHouseInfo = householdsService.householdWrites("house-info");

export async function getHouseInfo(
  userId: string,
): Promise<{ entries: Entry[]; departure: Departure | null }> {
  const household = await householdsService.getMembershipOf(userId);
  const [records, departures] = await Promise.all([
    houseInfoRepo.findEntries(household.id, noTransaction),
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
    const { row, created } = await createOnce({
      hold: () => houseInfoRepo.holdEntries(householdId, tx),
      find: () => houseInfoRepo.findEntry({ householdId, entryId: id }, tx),
      check: async () => {
        if ((await houseInfoRepo.countEntries(householdId, tx)) >= MAX_ENTRIES) {
          throw entryLimitReached();
        }
      },
      insert: () => houseInfoRepo.insertEntry({ id, householdId, ...valuesOf(input, userId) }, tx),
      taken: entryIdTaken,
    });
    if (created) scope.changed();
    return toEntry(row);
  });
}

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

export async function deleteEntry(userId: string, entryId: string): Promise<void> {
  annotate("house_info", { entry_id: entryId });
  await writeHouseInfo(userId, async (scope) => {
    const ref = { householdId: scope.householdId, entryId };
    if (await houseInfoRepo.deleteEntry(ref, scope.tx)) scope.changed();
  });
}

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

function toDeparture(departures: { name: string; leftAt: Temporal.Instant }[]): Departure | null {
  const [latest] = departures;
  if (!latest) return null;
  return { names: [...new Set(departures.map(({ name }) => name))], leftAt: latest.leftAt };
}
