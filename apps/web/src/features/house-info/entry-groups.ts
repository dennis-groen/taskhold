// How House info is laid out: one group per kind in a fixed order, A to Z within each, with kinds
// this build doesn't know (added in a later version) at the end, shown read-only from their lines.
import { ENTRY_KINDS, kindOf, OTHER_KIND } from "./entry-kinds.ts";
import type { Entry } from "./house-info.api.ts";

export type EntryGroup = {
  heading: string;
  /** False for kinds from a newer version of the app, which this one only shows */
  known: boolean;
  entries: Entry[];
};

const byTitle = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function groupEntries(entries: readonly Entry[]): EntryGroup[] {
  const sorted = entries.toSorted((a, b) => byTitle.compare(a.title, b.title));
  const groups: EntryGroup[] = ENTRY_KINDS.map(({ kind, heading }) => ({
    heading,
    known: true,
    entries: sorted.filter((entry) => entry.kind === kind),
  }));
  groups.push({
    heading: OTHER_KIND.heading,
    known: false,
    entries: sorted.filter((entry) => kindOf(entry.kind) === null),
  });
  return groups.filter((group) => group.entries.length > 0);
}
