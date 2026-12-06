// After someone leaves or is removed, the app can't make them forget a code. What it can do is
// say which hidden entries they knew, so the rest can change any that matter. An entry stops
// counting once it's changed after they left; "Leave as is" ends the notice.
import type { Entry, HouseInfo } from "./house-info.api.ts";
import { m } from "@/paraglide/messages.js";

/** `count`: how many hidden entries it names */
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
    text: m.house_info_left({ names: listOf(departure.names), secrets: listOf(known) }),
    count: known.length,
    leftAt: departure.leftAt,
  };
}

const byTitle = new Intl.Collator(undefined, { sensitivity: "base" });

// What's hidden, not whether the entry says to hide it: a network without a password hides nothing
const hasHiddenLine = (entry: Entry) => entry.lines.some((line) => line.sensitive);

/** "the Fernhill-5G Wi-Fi password", so a network's name doesn't read as a code */
function secretOf(entry: Entry): string {
  switch (entry.kind) {
    case "wifi":
      return m.house_info_secret_wifi({ title: entry.title });
    case "code":
      return m.house_info_secret_code({ title: entry.title });
    case "note":
      return m.house_info_secret_note({ title: entry.title });
    case "contact":
      return entry.title;
  }
}

function changedBefore(entry: Entry, instant: Temporal.Instant): boolean {
  return Temporal.Instant.compare(Temporal.Instant.from(entry.updatedAt), instant) < 0;
}

const listOf = (words: readonly string[]) =>
  new Intl.ListFormat("en-GB", { type: "conjunction" }).format(words);
