// How an entry's fields are stored: as JSON sealed with the app's key (lib/encryption.ts), bound
// to the entry's household and id so a sealed value copied to another row won't open. Used by
// house-info.repo.ts, and by demo.repo.ts to seed a demo's House info.
import { seal, unseal } from "../../lib/encryption.ts";

/** An entry, by the household it belongs to and its id */
export type EntryRef = { householdId: string; entryId: string };

const contextOf = (ref: EntryRef) => `house_info_entry:${ref.householdId}:${ref.entryId}`;

export function sealFields(ref: EntryRef, fields: unknown): string {
  return seal(JSON.stringify(fields), contextOf(ref));
}

export function openFields(ref: EntryRef, sealed: string): unknown {
  return JSON.parse(unseal(sealed, contextOf(ref)));
}
