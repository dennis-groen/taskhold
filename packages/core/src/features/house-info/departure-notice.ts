import { kindOf } from "./entry-kinds.ts";
import type { Entry, HouseInfo } from "./house-info.api.ts";

export type DepartureNotice = { text: string; count: number; leftAt: string };

export function departureNotice(info: HouseInfo): DepartureNotice | null {
  const { departure } = info;
  if (!departure) return null;
  const leftAt = Temporal.Instant.from(departure.leftAt);
  const known = info.entries
    .filter((entry) => hasHiddenLine(entry) && changedBefore(entry, leftAt))
    .toSorted((a, b) => byTitle.compare(a.title, b.title))
    .map(secretOf);
  if (known.length === 0) return null;
  return {
    text: `${listOf(departure.names)} left. They knew ${listOf(known)}.`,
    count: known.length,
    leftAt: departure.leftAt,
  };
}

const byTitle = new Intl.Collator(undefined, { sensitivity: "base" });

const hasHiddenLine = (entry: Entry) => entry.lines.some((line) => line.sensitive);

const secretOf = (entry: Entry) => kindOf(entry.kind)?.secret(entry.title) ?? entry.title;

function changedBefore(entry: Entry, instant: Temporal.Instant): boolean {
  return Temporal.Instant.compare(Temporal.Instant.from(entry.updatedAt), instant) < 0;
}

const listOf = (words: readonly string[]) =>
  new Intl.ListFormat("en-GB", { type: "conjunction" }).format(words);
