// What leaving a shopping trip, or clearing its list's ticked items, does to the trip
// (docs/features.md, Several people, one trip). The API's leave() (shopping-trips.ts) does the
// writes for the answer; the web app (as @taskhold/api/trip-leaving) shows the same answer on the
// phone straight away and words the hint and toast from it, so the two can't disagree.
//
// It imports nothing at runtime (lint enforces it), so the web app bundles only this file.

/** What leaving a trip, or clearing its list's ticked items, does (docs/features.md, Several people, one trip) */
export type TripLeaving =
  /** Not on it, or a request for a stay they've since left: nothing changes */
  | "not-on-trip"
  /** Only they go; the others stay out */
  | "left"
  /** They were the last one on it */
  | "ended"
  /** Cleared with nothing left to get: over for everyone */
  | "finished";

export function tripLeaving({
  stay,
  meant,
  others,
  clearing,
  stillToGet,
}: {
  /** The caller's stay on the running trip, if they're on it */
  stay: { joinedAt: string | Temporal.Instant } | null;
  /** The stay the request meant (clear-checked's joinedAt); undefined from older apps and End trip */
  meant?: string | undefined;
  /** How many others are on the trip */
  others: number;
  clearing: boolean;
  /** Items on the list not ticked */
  stillToGet: number;
}): TripLeaving {
  if (!stay || (meant !== undefined && !sameStay(meant, stay.joinedAt))) return "not-on-trip";
  if (clearing && stillToGet === 0) return "finished";
  return others > 0 ? "left" : "ended";
}

/** The database keeps microseconds, so a stay sent back with more digits is still the same one */
function sameStay(meant: string, joinedAt: string | Temporal.Instant): boolean {
  return Temporal.Instant.from(meant).round("microsecond").equals(Temporal.Instant.from(joinedAt));
}
