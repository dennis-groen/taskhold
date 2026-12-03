// After someone leaves or is removed, the app can't make them forget a code. What it can do is
// say which hidden entries they knew, so the rest can change any that matter. An entry stops
// counting once it's changed after they left; "Leave as is" ends the notice.
import type { Entry, HouseInfo } from "./house-info.api.ts";

export type DepartureNotice = { text: string; leftAt: string };

export function departureNotice(info: HouseInfo): DepartureNotice | null {
  const { departure } = info;
  if (!departure) return null;
  const leftAt = Temporal.Instant.from(departure.leftAt);
  const known = info.entries
    .filter((entry) => entry.sensitive && changedBefore(entry, leftAt))
    .map((entry) => entry.title)
    .toSorted(new Intl.Collator(undefined, { sensitivity: "base" }).compare);
  if (known.length === 0) return null;
  return {
    text: `${listOf(departure.names)} left. They knew ${listOf(known)}.`,
    leftAt: departure.leftAt,
  };
}

function changedBefore(entry: Entry, instant: Temporal.Instant): boolean {
  return Temporal.Instant.compare(Temporal.Instant.from(entry.updatedAt), instant) < 0;
}

const listOf = (words: readonly string[]) =>
  new Intl.ListFormat("en-GB", { type: "conjunction" }).format(words);
