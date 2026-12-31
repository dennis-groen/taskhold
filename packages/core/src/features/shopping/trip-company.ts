import { firstNames, type Shopper, type TripView } from "./shopping-trip.ts";

export type Company = {
  out: boolean;
  others: readonly Shopper[];
  ticks: number;
  leftNote: string | null;
  said: string;
};

type Now = { trip: TripView; ticks: number };

export function companyAt({ trip, ticks }: Now): Company {
  return { out: trip.me !== null, others: trip.others, ticks, leftNote: null, said: "" };
}

export function companyFor(prev: Company, now: Now): Company {
  const next = companyAt(now);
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
  return { ...prev, ticks: next.ticks, leftNote: next.ticks > prev.ticks ? null : prev.leftNote };
}

export function hasCompany({ others, leftNote }: Company): boolean {
  return others.length > 0 || leftNote !== null;
}

function without(some: readonly Shopper[], others: readonly Shopper[]): Shopper[] {
  return some.filter((shopper) => !others.some((other) => other.id === shopper.id));
}

function same(some: readonly Shopper[], others: readonly Shopper[]): boolean {
  return some.length === others.length && without(some, others).length === 0;
}
