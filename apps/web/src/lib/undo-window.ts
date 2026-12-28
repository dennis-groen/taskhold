/** How long the latest tick or skip can be taken back from its sheet; after that it stands */
const UNDO_WITHIN = Temporal.Duration.from({ hours: 24 });

export function canStillUndo(made: Temporal.Instant, now: Temporal.Instant): boolean {
  return Temporal.Duration.compare(now.since(made), UNDO_WITHIN) < 0;
}
