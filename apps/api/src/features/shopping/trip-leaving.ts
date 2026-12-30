export type TripLeaving = "not-on-trip" | "left" | "ended" | "finished";

export function tripLeaving({
  stay,
  meant,
  others,
  clearing,
  stillToGet,
}: {
  stay: { joinedAt: string | Temporal.Instant } | null;
  meant?: string | undefined;
  others: number;
  clearing: boolean;
  stillToGet: number;
}): TripLeaving {
  if (!stay || (meant !== undefined && !sameStay(meant, stay.joinedAt))) return "not-on-trip";
  if (clearing && stillToGet === 0) return "finished";
  return others > 0 ? "left" : "ended";
}

function sameStay(meant: string, joinedAt: string | Temporal.Instant): boolean {
  return Temporal.Instant.from(meant).round("microsecond").equals(Temporal.Instant.from(joinedAt));
}
