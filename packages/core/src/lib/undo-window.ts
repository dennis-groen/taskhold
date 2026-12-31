const UNDO_WITHIN = Temporal.Duration.from({ hours: 24 });

export function canStillUndo(made: Temporal.Instant, now: Temporal.Instant): boolean {
  return Temporal.Duration.compare(now.since(made), UNDO_WITHIN) < 0;
}
