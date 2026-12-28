// Who joins and leaves while you're out on a trip. Someone who leaves takes their last-seen line
// with them, so the bar says they've gone rather than let it vanish. Pure, so the trip bar only
// hands it the trip as it changes.
import { firstNames, type Shopper, type TripView } from "./shopping-trip.ts";

export type Company = {
  /** The viewer is on the trip */
  out: boolean;
  others: readonly Shopper[];
  /** How many ticks on the list are the viewer's */
  ticks: number;
  /** "Noor left the trip", until the viewer's next tick */
  leftNote: string | null;
  /** What screen readers hear: who last joined or left */
  said: string;
};

type Now = { trip: TripView; ticks: number };

export function companyAt({ trip, ticks }: Now): Company {
  return { out: trip.me !== null, others: trip.others, ticks, leftNote: null, said: "" };
}

/** The next state; `prev` itself when nothing changes */
export function companyFor(prev: Company, now: Now): Company {
  const next = companyAt(now);
  // Your own coming and going shows by itself
  if (!prev.out || !next.out) {
    return prev.out === next.out && prev.ticks === next.ticks && same(prev.others, next.others)
      ? prev
      : next;
  }
  const gone = without(prev.others, next.others);
  if (gone.length > 0) {
    const leftNote = `${firstNames(gone)} left the trip`;
    return { ...next, leftNote, said: leftNote };
  }
  const came = without(next.others, prev.others);
  if (came.length > 0) return { ...next, said: `${firstNames(came)} joined you` };
  if (prev.ticks === next.ticks) return prev;
  // Clearing takes your ticks off the list too, so only a new one counts as having read it
  return { ...prev, ticks: next.ticks, leftNote: next.ticks > prev.ticks ? null : prev.leftNote };
}

/** Someone's out with you, or has only just left */
export function hasCompany({ others, leftNote }: Company): boolean {
  return others.length > 0 || leftNote !== null;
}

function without(some: readonly Shopper[], others: readonly Shopper[]): Shopper[] {
  return some.filter((shopper) => !others.some((other) => other.id === shopper.id));
}

function same(some: readonly Shopper[], others: readonly Shopper[]): boolean {
  return some.length === others.length && without(some, others).length === 0;
}
