// How House info is laid out: one group per kind in a fixed order, A to Z within each, with kinds
// this build doesn't know (added in a later version) at the end, shown read-only from their lines.
import type { Entry, EntryKind } from "./house-info.api.ts";

export const KIND_ORDER = [
  "wifi",
  "code",
  "contact",
  "note",
] as const satisfies readonly EntryKind[];

const HEADINGS: Record<EntryKind, string> = {
  wifi: "Wi-Fi",
  code: "Codes",
  contact: "Contacts",
  note: "Notes",
};

export type EntryGroup = {
  heading: string;
  /** False for kinds from a newer version of the app, which this one only shows */
  known: boolean;
  entries: Entry[];
};

/** Whether this build of the app knows how to show and edit the entry's kind */
export function isKnownKind(kind: string): kind is EntryKind {
  return KIND_ORDER.some((known) => known === kind);
}

const byTitle = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function groupEntries(entries: readonly Entry[]): EntryGroup[] {
  const sorted = entries.toSorted((a, b) => byTitle.compare(a.title, b.title));
  const groups: EntryGroup[] = KIND_ORDER.map((kind) => ({
    heading: HEADINGS[kind],
    known: true,
    entries: sorted.filter((entry) => entry.kind === kind),
  }));
  groups.push({
    heading: "Other",
    known: false,
    entries: sorted.filter((entry) => !isKnownKind(entry.kind)),
  });
  return groups.filter((group) => group.entries.length > 0);
}
