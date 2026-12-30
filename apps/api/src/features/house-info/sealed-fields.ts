import { seal, unseal } from "../../lib/encryption.ts";

export type EntryRef = { householdId: string; entryId: string };

const contextOf = (ref: EntryRef) => `house_info_entry:${ref.householdId}:${ref.entryId}`;

export function sealFields(ref: EntryRef, fields: unknown): string {
  return seal(JSON.stringify(fields), contextOf(ref));
}

export function openFields(ref: EntryRef, sealed: string): unknown {
  return JSON.parse(unseal(sealed, contextOf(ref)));
}
